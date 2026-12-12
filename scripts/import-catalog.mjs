#!/usr/bin/env node
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import pg from "pg";

const { Pool } = pg;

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

const VALID_IMAGE_PERMISSIONS = new Set([
  "affiliate_feed",
  "aggregator",
  "owned",
  "none",
]);

function normalizeImagePermission(raw) {
  const val = String(raw || "").trim().toLowerCase();
  if (!val) return "none";
  return VALID_IMAGE_PERMISSIONS.has(val) ? val : null;
}

function parseArgs(argv) {
  const out = { file: "", dryRun: false };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--file" && argv[i + 1]) {
      out.file = argv[i + 1];
      i += 1;
    } else if (argv[i] === "--dry-run") {
      out.dryRun = true;
    }
  }
  return out;
}

function parseCsvLine(line) {
  const fields = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      fields.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  fields.push(cur.trim());
  return fields;
}

function normalizeTag(raw) {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-")
    .replace(/[^a-z0-9-]/g, "");
}

function isValidUrl(raw) {
  if (raw.startsWith("/assets/") || raw.startsWith("/retailer/")) return true;
  try {
    const u = new URL(raw);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

export function validateCsv(csvText) {
  const lines = csvText
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    return { ok: false, products: [], errors: [{ row: 1, message: "CSV must have header and >= 1 row" }] };
  }

  const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
  const missing = REQUIRED_HEADERS.filter((h) => !headers.includes(h));
  if (missing.length > 0) {
    return { ok: false, products: [], errors: [{ row: 1, message: `Missing columns: ${missing.join(", ")}` }] };
  }

  const errors = [];
  const products = [];
  const seen = new Set();

  for (let i = 1; i < lines.length; i += 1) {
    const rowNum = i + 1;
    const cols = parseCsvLine(lines[i]);
    if (cols.length !== headers.length) {
      errors.push({ row: rowNum, message: `Expected ${headers.length} columns, found ${cols.length}` });
      continue;
    }
    const r = {};
    headers.forEach((h, idx) => {
      r[h] = cols[idx];
    });

    const priceCents = Number(r.price_cents);
    const currency = (r.currency || "").toUpperCase();
    const category = normalizeTag(r.category);
    const color = normalizeTag(r.color);
    const tags = Array.from(new Set((r.tags || "").split("|").map(normalizeTag).filter(Boolean)));

    if (!r.retailer || !r.retailer_item_key || !r.brand || !r.name) {
      errors.push({ row: rowNum, message: "Missing retailer, retailer_item_key, brand, or name" });
      continue;
    }
    if (!isValidUrl(r.canonical_url)) {
      errors.push({ row: rowNum, message: `Invalid canonical_url: ${r.canonical_url}` });
      continue;
    }
    if (!isValidUrl(r.image_url)) {
      errors.push({ row: rowNum, message: `Invalid image_url: ${r.image_url}` });
      continue;
    }
    if (!Number.isInteger(priceCents) || priceCents <= 0) {
      errors.push({ row: rowNum, message: `Invalid price_cents: ${r.price_cents}` });
      continue;
    }
    if (!/^[A-Z]{3}$/.test(currency)) {
      errors.push({ row: rowNum, message: `Invalid currency: ${r.currency}` });
      continue;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.price_checked_at)) {
      errors.push({ row: rowNum, message: `Invalid price_checked_at: ${r.price_checked_at}` });
      continue;
    }
    if (!category || !color) {
      errors.push({ row: rowNum, message: "Missing category or color" });
      continue;
    }

    const dedupeKey = `${r.retailer.toLowerCase()}::${r.retailer_item_key}`;
    if (seen.has(dedupeKey)) {
      errors.push({ row: rowNum, message: `Duplicate key in batch: ${dedupeKey}` });
      continue;
    }
    seen.add(dedupeKey);

    const shipsToUs = (r.ships_to_us || "").toLowerCase() === "true";
    const shippingVerifiedAt = /^\d{4}-\d{2}-\d{2}$/.test(r.shipping_verified_at || "")
      ? r.shipping_verified_at
      : null;
    const imagePermission = normalizeImagePermission(r.image_permission);
    if (!imagePermission) {
      errors.push({
        row: rowNum,
        message: `Invalid image_permission: ${r.image_permission} (must be affiliate_feed, aggregator, owned, or none)`,
      });
      continue;
    }

    const id = `prd_${crypto.createHash("sha256").update(dedupeKey).digest("hex").slice(0, 16)}`;
    products.push({
      id,
      retailer: r.retailer,
      retailerItemKey: r.retailer_item_key,
      canonicalUrl: r.canonical_url,
      brand: r.brand.toUpperCase(),
      name: r.name.toUpperCase(),
      imageUrl: r.image_url,
      imagePermission,
      priceCents,
      currency,
      category,
      color,
      tags,
      active: r.active.toLowerCase() === "true",
      shipsToUs,
      shippingVerifiedAt,
      priceCheckedAt: r.price_checked_at,
      isDemo: r.is_demo.toLowerCase() === "true",
      lookLabel: r.look_label || undefined,
    });
  }

  return { ok: errors.length === 0, products, errors };
}

export async function runImport({ filePath, dryRun = false, localStorePath }) {
  const csvText = fs.readFileSync(filePath, "utf8");
  const validation = validateCsv(csvText);

  if (!validation.ok) {
    return {
      ok: false,
      dryRun,
      errors: validation.errors,
      inserted: 0,
      updated: 0,
      totalRows: 0,
    };
  }

  if (dryRun) {
    return {
      ok: true,
      dryRun: true,
      errors: [],
      inserted: 0,
      updated: 0,
      totalRows: validation.products.length,
    };
  }

  if (process.env.DATABASE_URL) {
    const pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: process.env.DATABASE_URL.includes("localhost")
        ? undefined
        : { rejectUnauthorized: false },
    });
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      let inserted = 0;
      let updated = 0;
      for (const item of validation.products) {
        const res = await client.query(
          `INSERT INTO products (
             id, retailer, retailer_item_key, canonical_url, brand, name, image_url, image_permission,
             price_cents, currency, category, color, tags, active, ships_to_us, shipping_verified_at, price_checked_at, is_demo, look_label
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14,$15,$16,$17,$18,$19)
           ON CONFLICT (retailer, retailer_item_key) DO UPDATE SET
             canonical_url = EXCLUDED.canonical_url,
             brand = EXCLUDED.brand,
             name = EXCLUDED.name,
             image_url = EXCLUDED.image_url,
             image_permission = EXCLUDED.image_permission,
             price_cents = EXCLUDED.price_cents,
             currency = EXCLUDED.currency,
             category = EXCLUDED.category,
             color = EXCLUDED.color,
             tags = EXCLUDED.tags,
             active = EXCLUDED.active,
             ships_to_us = EXCLUDED.ships_to_us,
             shipping_verified_at = EXCLUDED.shipping_verified_at,
             price_checked_at = EXCLUDED.price_checked_at,
             is_demo = EXCLUDED.is_demo,
             look_label = EXCLUDED.look_label,
             updated_at = NOW()
           RETURNING (xmax = 0) AS was_inserted`,
          [
            item.id,
            item.retailer,
            item.retailerItemKey,
            item.canonicalUrl,
            item.brand,
            item.name,
            item.imageUrl,
            item.imagePermission,
            item.priceCents,
            item.currency,
            item.category,
            item.color,
            JSON.stringify(item.tags),
            item.active,
            item.shipsToUs,
            item.shippingVerifiedAt,
            item.priceCheckedAt,
            item.isDemo,
            item.lookLabel ?? null,
          ]
        );
        if (res.rows[0]?.was_inserted) inserted += 1;
        else updated += 1;
      }
      await client.query("COMMIT");
      return {
        ok: true,
        dryRun: false,
        target: "neon",
        errors: [],
        inserted,
        updated,
        totalRows: validation.products.length,
      };
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
      await pool.end();
    }
  }

  // Local store fallback (transactional atomic replace)
  const storePath =
    localStorePath ||
    process.env.DRESSVO_LOCAL_STORE_PATH ||
    path.join(process.cwd(), "data", "local-dev-store.json");

  let db = {
    users: [],
    sessions: [],
    resetTokens: [],
    products: [],
    swipeDecisions: [],
    tasteProfiles: {},
  };
  if (fs.existsSync(storePath)) {
    db = JSON.parse(fs.readFileSync(storePath, "utf8"));
  }

  const nextProducts = [...(db.products || [])];
  let inserted = 0;
  let updated = 0;

  for (const item of validation.products) {
    const idx = nextProducts.findIndex(
      (p) =>
        p.retailer.toLowerCase() === item.retailer.toLowerCase() &&
        p.retailerItemKey === item.retailerItemKey
    );
    if (idx >= 0) {
      nextProducts[idx] = { ...item, id: nextProducts[idx].id };
      updated += 1;
    } else {
      nextProducts.push(item);
      inserted += 1;
    }
  }

  db.products = nextProducts;
  fs.mkdirSync(path.dirname(storePath), { recursive: true });
  const tmpPath = `${storePath}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), "utf8");
  fs.renameSync(tmpPath, storePath);

  return {
    ok: true,
    dryRun: false,
    target: "local-store",
    errors: [],
    inserted,
    updated,
    totalRows: validation.products.length,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { file, dryRun } = parseArgs(process.argv.slice(2));
  if (!file) {
    console.error("Usage: node scripts/import-catalog.mjs --file <path.csv> [--dry-run]");
    process.exit(1);
  }
  runImport({ filePath: path.resolve(file), dryRun })
    .then((result) => {
      if (!result.ok) {
        console.error("Validation failed — batch rejected with 0 rows written:");
        for (const err of result.errors) {
          console.error(`  Row ${err.row}: ${err.message}`);
        }
        process.exit(1);
      }
      if (result.dryRun) {
        console.log(`DRY RUN OK: ${result.totalRows} rows validated with 0 errors.`);
      } else {
        console.log(
          `IMPORT OK (${result.target}): ${result.inserted} inserted, ${result.updated} updated (${result.totalRows} total in batch).`
        );
      }
    })
    .catch((err) => {
      console.error("Import error:", err.message);
      process.exit(1);
    });
}
