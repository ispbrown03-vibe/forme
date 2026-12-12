import crypto from "node:crypto";
import { normalizeTag } from "@/lib/fixtures";
import type { NormalizedProduct, ProductSource, SearchParams } from "./types";

const DEFAULT_CHANNEL3_BASE_URL = "https://api.trychannel3.com";

let missingKeyWarned = false;

interface Channel3RawProduct {
  id?: string | number;
  title?: string;
  name?: string;
  brand?: string;
  brand_name?: string;
  retailer?: string;
  retailer_name?: string;
  merchant?: string;
  price?: number | string | { price?: number; amount?: number; currency?: string };
  currency?: string;
  category?: string;
  color?: string;
  tags?: string[];
  image_url?: string;
  images?: Array<string | { url?: string }>;
  url?: string;
  product_url?: string;
  affiliate_url?: string;
  availability?: string;
  in_stock?: boolean;
  sizes?: string[];
  variants?: Array<{ size?: string; in_stock?: boolean; available?: boolean }>;
}

function extractPriceCents(raw: Channel3RawProduct["price"]): number {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return raw > 1000 ? Math.round(raw) : Math.round(raw * 100);
  }
  if (typeof raw === "string") {
    const parsed = Number(raw.replace(/[^0-9.]/g, ""));
    return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed * 100) : 0;
  }
  if (raw && typeof raw === "object") {
    const val = raw.price ?? raw.amount;
    if (typeof val === "number" && Number.isFinite(val)) {
      return Math.round(val * 100);
    }
  }
  return 0;
}

function extractImageUrl(raw: Channel3RawProduct): string | null {
  if (raw.image_url && raw.image_url.startsWith("http")) return raw.image_url;
  if (Array.isArray(raw.images) && raw.images.length > 0) {
    const first = raw.images[0];
    if (typeof first === "string" && first.startsWith("http")) return first;
    if (first && typeof first === "object" && typeof first.url === "string") {
      return first.url;
    }
  }
  return null;
}

function extractSizes(raw: Channel3RawProduct): string[] {
  if (Array.isArray(raw.variants) && raw.variants.length > 0) {
    return Array.from(
      new Set(
        raw.variants
          .filter((v) => v.in_stock !== false && v.available !== false)
          .map((v) => String(v.size || "").trim().toUpperCase())
          .filter(Boolean)
      )
    );
  }
  if (Array.isArray(raw.sizes)) {
    return Array.from(
      new Set(raw.sizes.map((s) => String(s || "").trim().toUpperCase()).filter(Boolean))
    );
  }
  return [];
}

function buildSearchQuery(params: SearchParams): string {
  const parts: string[] = [];
  if (params.styleTags?.length) {
    parts.push(...params.styleTags.slice(0, 3));
  } else if (params.taste?.boardSummary?.style?.length) {
    parts.push(...params.taste.boardSummary.style.slice(0, 3));
  }
  if (params.taste?.boardSummary?.color?.length) {
    parts.push(params.taste.boardSummary.color[0]);
  }
  if (params.taste?.favoredBrands?.length) {
    parts.push(params.taste.favoredBrands[0]);
  }
  if (parts.length === 0) {
    parts.push("women fashion clothing");
  }
  return parts.join(" ");
}

/**
 * Channel3 aggregator adapter.
 * Reads `process.env.CHANNEL3_API_KEY`. If missing, logs a single warning
 * and returns `null` so SourceRegistry gracefully skips registration.
 */
export function createChannel3Source(opts?: {
  apiKey?: string;
  baseUrl?: string;
}): ProductSource | null {
  const apiKey = (opts?.apiKey ?? process.env.CHANNEL3_API_KEY ?? "").trim();
  if (!apiKey) {
    if (!missingKeyWarned) {
      missingKeyWarned = true;
      console.warn(
        "[sources] CHANNEL3_API_KEY is not set — skipping Channel3Source registration."
      );
    }
    return null;
  }

  const baseUrl = (
    opts?.baseUrl ??
    process.env.CHANNEL3_API_BASE_URL ??
    DEFAULT_CHANNEL3_BASE_URL
  ).replace(/\/$/, "");

  return {
    name: "channel3",
    async search(params: SearchParams): Promise<NormalizedProduct[]> {
      const query = buildSearchQuery(params);
      const maxBudgetCents =
        params.maxPriceCents ?? params.taste?.maxBudgetCents ?? null;

      const body: Record<string, unknown> = {
        query,
        limit: params.limit ?? 20,
      };
      if (typeof maxBudgetCents === "number" && maxBudgetCents > 0) {
        body.filters = {
          price: { max_price: Math.round(maxBudgetCents / 100) },
          availability: ["InStock"],
        };
      }

      const res = await fetch(`${baseUrl}/v0/search`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(8000),
      });

      if (!res.ok) {
        throw new Error(`Channel3 HTTP ${res.status}`);
      }

      const json = (await res.json()) as
        | Channel3RawProduct[]
        | { products?: Channel3RawProduct[]; results?: Channel3RawProduct[] };

      const rawList: Channel3RawProduct[] = Array.isArray(json)
        ? json
        : Array.isArray(json.products)
          ? json.products
          : Array.isArray(json.results)
            ? json.results
            : [];

      const out: NormalizedProduct[] = [];
      for (const p of rawList) {
        const productUrl = p.affiliate_url || p.url || p.product_url || "";
        const priceCents = extractPriceCents(p.price);
        const title = (p.title || p.name || "").trim();
        if (!productUrl || !title || priceCents <= 0) continue;

        const retailer = (
          p.retailer_name ||
          p.retailer ||
          p.merchant ||
          p.brand_name ||
          p.brand ||
          "Channel3 Partner"
        ).trim();
        const brand = (p.brand_name || p.brand || retailer).trim().toUpperCase();
        const retailerProductId = String(
          p.id ?? crypto.createHash("sha256").update(productUrl).digest("hex").slice(0, 12)
        );
        const category = normalizeTag(p.category || "tops") || "tops";
        const color = normalizeTag(p.color || "neutral") || "neutral";
        const tags = Array.from(
          new Set(
            [
              ...(Array.isArray(p.tags) ? p.tags.map(normalizeTag) : []),
              category,
              color,
            ].filter(Boolean)
          )
        );
        const inStock =
          p.in_stock !== false &&
          String(p.availability ?? "InStock").toLowerCase() !== "outofstock";

        out.push({
          id: `channel3:${retailerProductId}`,
          source: "channel3",
          retailer,
          retailerProductId,
          title: title.toUpperCase(),
          brand,
          priceCents,
          currency: (p.currency || "USD").toUpperCase(),
          category,
          color,
          tags,
          sizes: extractSizes(p),
          imageUrl: extractImageUrl(p),
          // Granted via Channel3 aggregator API terms.
          imagePermission: "aggregator",
          productUrl: p.url || p.product_url || productUrl,
          affiliateUrl: p.affiliate_url ?? null,
          inStock,
          shipsToUs: true,
        });
      }

      return out;
    },
  };
}
