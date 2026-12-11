import crypto from "node:crypto";
import { normalizeTag } from "./fixtures";
import type { Product } from "./types";

export interface CsvValidationResult {
  ok: boolean;
  products: Product[];
  errors: Array<{ row: number; message: string }>;
}

const REQUIRED_HEADERS = [
  "retailer",
  "retailer_item_key",
  "canonical_url",
  "brand",
  "name",
  "image_url",
  "price_cents",
  "currency",
  "category",
  "color",
  "tags",
  "active",
  "price_checked_at",
  "is_demo",
];

function parseCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      fields.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

function isValidUrl(raw: string): boolean {
  if (raw.startsWith("/assets/") || raw.startsWith("/retailer/")) return true;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function validateCatalogCsv(csvText: string): CsvValidationResult {
  const lines = csvText
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    return {
      ok: false,
      products: [],
      errors: [{ row: 1, message: "CSV must include header row and at least one product row." }],
    };
  }

  const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
  const missing = REQUIRED_HEADERS.filter((h) => !headers.includes(h));
  if (missing.length > 0) {
    return {
      ok: false,
      products: [],
      errors: [{ row: 1, message: `Missing required columns: ${missing.join(", ")}` }],
    };
  }

  const errors: Array<{ row: number; message: string }> = [];
  const products: Product[] = [];
  const seenKeys = new Set<string>();

  for (let i = 1; i < lines.length; i += 1) {
    const rowNum = i + 1;
    const cols = parseCsvLine(lines[i]);
    if (cols.length !== headers.length) {
      errors.push({
        row: rowNum,
        message: `Expected ${headers.length} columns, found ${cols.length}.`,
      });
      continue;
    }

    const row: Record<string, string> = {};
    headers.forEach((h, idx) => {
      row[h] = cols[idx];
    });

    const retailer = row.retailer;
    const retailerItemKey = row.retailer_item_key;
    const canonicalUrl = row.canonical_url;
    const brand = row.brand;
    const name = row.name;
    const imageUrl = row.image_url;
    const priceCents = Number(row.price_cents);
    const currency = row.currency.toUpperCase();
    const category = normalizeTag(row.category);
    const color = normalizeTag(row.color);
    const tags = row.tags
      .split("|")
      .map(normalizeTag)
      .filter(Boolean);
    const active = row.active.toLowerCase() === "true";
    const priceCheckedAt = row.price_checked_at;
    const isDemo = row.is_demo.toLowerCase() === "true";

    if (!retailer || !retailerItemKey || !brand || !name) {
      errors.push({ row: rowNum, message: "retailer, retailer_item_key, brand, and name are required." });
      continue;
    }
    if (!isValidUrl(canonicalUrl)) {
      errors.push({ row: rowNum, message: `Invalid canonical_url: "${canonicalUrl}"` });
      continue;
    }
    if (!isValidUrl(imageUrl)) {
      errors.push({ row: rowNum, message: `Invalid image_url: "${imageUrl}"` });
      continue;
    }
    if (!Number.isInteger(priceCents) || priceCents <= 0) {
      errors.push({ row: rowNum, message: `price_cents must be a positive integer, got "${row.price_cents}"` });
      continue;
    }
    if (!/^[A-Z]{3}$/.test(currency)) {
      errors.push({ row: rowNum, message: `currency must be a 3-letter ISO code, got "${row.currency}"` });
      continue;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(priceCheckedAt)) {
      errors.push({ row: rowNum, message: `price_checked_at must be YYYY-MM-DD, got "${priceCheckedAt}"` });
      continue;
    }
    if (!category || !color) {
      errors.push({ row: rowNum, message: "category and color are required." });
      continue;
    }

    const dedupeKey = `${retailer.toLowerCase()}::${retailerItemKey}`;
    if (seenKeys.has(dedupeKey)) {
      errors.push({ row: rowNum, message: `Duplicate retailer + retailer_item_key in batch: ${dedupeKey}` });
      continue;
    }
    seenKeys.add(dedupeKey);

    const stableId =
      "prd_" +
      crypto
        .createHash("sha256")
        .update(dedupeKey)
        .digest("hex")
        .slice(0, 16);

    products.push({
      id: stableId,
      retailer,
      retailerItemKey,
      canonicalUrl,
      brand: brand.toUpperCase(),
      name: name.toUpperCase(),
      imageUrl,
      priceCents,
      currency,
      category,
      color,
      tags: Array.from(new Set(tags)),
      active,
      shipsToUs: (row.ships_to_us || "").toLowerCase() === "true",
      shippingVerifiedAt: /^\d{4}-\d{2}-\d{2}$/.test(row.shipping_verified_at || "")
        ? row.shipping_verified_at
        : undefined,
      priceCheckedAt,
      isDemo,
      lookLabel: row.look_label || undefined,
    });
  }

  return {
    ok: errors.length === 0,
    products,
    errors,
  };
}
