import crypto from "node:crypto";
import { normalizeTag } from "@/lib/fixtures";
import { isAllowedDefaultApparel } from "@/lib/products/apparel-filter";
import type { NormalizedProduct, ProductSource, SearchParams } from "./types";

const DEFAULT_CHANNEL3_BASE_URL = "https://api.trychannel3.com";

let missingKeyWarned = false;

interface Channel3Offer {
  url?: string;
  domain?: string;
  price?: { price?: number; compare_at_price?: number | null; currency?: string };
  availability?: string;
  shipping_policy?: {
    delivery_days_max?: number | null;
    fastest_delivery_days?: number | null;
  };
}

interface Channel3RawProduct {
  id?: string | number;
  title?: string;
  name?: string;
  description?: string;
  age?: string;
  gender?: string;
  brand?: string;
  brand_name?: string;
  brands?: Array<{ id?: string; name?: string }>;
  retailer?: string;
  retailer_name?: string;
  merchant?: string;
  price?: number | string | { price?: number; amount?: number; currency?: string };
  currency?: string;
  category?: string | { slug?: string; title?: string; path?: Array<{ slug?: string; title?: string }> };
  color?: string;
  colors?: Array<{ hex?: string; name?: string; percentage?: number }>;
  tags?: string[];
  materials?: string[];
  key_features?: string[];
  image_url?: string;
  images?: Array<string | { url?: string; cleaned_url?: string; is_main_image?: boolean; alt_text?: string }>;
  url?: string;
  product_url?: string;
  affiliate_url?: string;
  offers?: Channel3Offer[];
  availability?: string;
  in_stock?: boolean;
  sizes?: string[];
  variants?: Array<{ size?: string; in_stock?: boolean; available?: boolean }> | null;
}

const COLOR_KEYWORDS: Array<{ color: string; regex: RegExp }> = [
  { color: "black", regex: /\b(black|noir|onyx|jet)\b/i },
  { color: "white", regex: /\b(white|ivory|ecru|chalk)\b/i },
  { color: "cream", regex: /\b(cream|oatmeal|bone|beige|sand|tan|camel)\b/i },
  { color: "navy", regex: /\b(navy|midnight)\b/i },
  { color: "blue", regex: /\b(blue|cobalt|indigo|denim|chambray)\b/i },
  { color: "red", regex: /\b(red|crimson|scarlet|cherry)\b/i },
  { color: "burgundy", regex: /\b(burgundy|wine|maroon|oxblood|bordeaux)\b/i },
  { color: "pink", regex: /\b(pink|blush|rose|fuchsia|magenta)\b/i },
  { color: "green", regex: /\b(green|emerald|olive|sage|forest|khaki)\b/i },
  { color: "brown", regex: /\b(brown|espresso|chocolate|mocha|taupe)\b/i },
  { color: "grey", regex: /\b(grey|gray|charcoal|slate|silver)\b/i },
  { color: "yellow", regex: /\b(yellow|gold|mustard|butter)\b/i },
  { color: "lavender", regex: /\b(purple|lavender|lilac|plum)\b/i },
  { color: "coral", regex: /\b(coral|orange|terracotta|rust)\b/i },
];

function extractOffer(raw: Channel3RawProduct): Channel3Offer | null {
  if (!Array.isArray(raw.offers) || raw.offers.length === 0) return null;
  const inStock = raw.offers.find(
    (o) => String(o.availability ?? "InStock").toLowerCase() !== "outofstock"
  );
  return inStock ?? raw.offers[0];
}

function extractPriceCents(raw: Channel3RawProduct, offer: Channel3Offer | null): number {
  const offerPrice = offer?.price?.price;
  if (typeof offerPrice === "number" && Number.isFinite(offerPrice) && offerPrice > 0) {
    return Math.round(offerPrice * 100);
  }
  const p = raw.price;
  if (typeof p === "number" && Number.isFinite(p)) {
    return p > 1000 ? Math.round(p) : Math.round(p * 100);
  }
  if (typeof p === "string") {
    const parsed = Number(p.replace(/[^0-9.]/g, ""));
    return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed * 100) : 0;
  }
  if (p && typeof p === "object") {
    const val = p.price ?? p.amount;
    if (typeof val === "number" && Number.isFinite(val)) {
      return Math.round(val * 100);
    }
  }
  return 0;
}

function extractImageUrl(raw: Channel3RawProduct): string | null {
  if (raw.image_url && raw.image_url.startsWith("http")) return raw.image_url;
  if (Array.isArray(raw.images) && raw.images.length > 0) {
    const main = raw.images.find(
      (img) => typeof img === "object" && img !== null && img.is_main_image && img.url?.startsWith("http")
    );
    if (main && typeof main === "object" && main.url) return main.url;
    const first = raw.images[0];
    if (typeof first === "string" && first.startsWith("http")) return first;
    if (first && typeof first === "object") {
      if (typeof first.url === "string" && first.url.startsWith("http")) return first.url;
      if (typeof first.cleaned_url === "string" && first.cleaned_url.startsWith("http")) {
        return first.cleaned_url;
      }
    }
  }
  return null;
}

function extractCategory(raw: Channel3RawProduct, title: string): string {
  const pathText =
    typeof raw.category === "string"
      ? raw.category
      : [
          raw.category?.slug || "",
          raw.category?.title || "",
          ...(raw.category?.path?.map((p) => `${p.slug || ""} ${p.title || ""}`) || []),
        ].join(" ");
  const combined = `${pathText} ${title}`.toLowerCase();

  if (/\b(dress|dresses|gown|sundress)\b/.test(combined)) return "dresses";
  if (/\b(blazer|blazers|jacket|jackets|bomber|trench)\b/.test(combined)) return "jackets";
  if (/\b(coat|coats|parka|overcoat|puffer)\b/.test(combined)) return "coats";
  if (/\b(jean|jeans|denim)\b/.test(combined)) return "denim";
  if (/\b(pant|pants|trouser|trousers|legging|leggings|jogger)\b/.test(combined)) return "pants";
  if (/\b(skirt|skirts)\b/.test(combined)) return "skirts";
  if (/\b(sweater|knit|knitwear|cardigan|pullover|hoodie|sweatshirt)\b/.test(combined)) return "knitwear";
  if (/\b(shoe|shoes|boot|boots|loafer|sneaker|heel|sandal|flat|mule)\b/.test(combined)) return "shoes";
  if (/\b(bag|bags|tote|handbag|clutch|crossbody|backpack)\b/.test(combined)) return "bags";
  if (/\b(belt|jewelry|necklace|earring|sunglasses|hat|scarf|accessories)\b/.test(combined)) {
    return "accessories";
  }
  if (/\b(top|tops|shirt|blouse|tee|t-shirt|tank|camisole|bodysuit|polo)\b/.test(combined)) {
    return "tops";
  }
  return "tops";
}

function extractColor(raw: Channel3RawProduct, title: string): string {
  if (raw.color && raw.color.trim()) {
    return normalizeTag(raw.color) || "neutral";
  }
  const firstAlt =
    Array.isArray(raw.images) && typeof raw.images[0] === "object" && raw.images[0]
      ? raw.images[0].alt_text || ""
      : "";
  const haystack = `${title} ${raw.description || ""} ${firstAlt}`;
  for (const entry of COLOR_KEYWORDS) {
    if (entry.regex.test(haystack)) {
      return entry.color;
    }
  }
  return "neutral";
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

const CATEGORY_ROTATION = [
  "blazer",
  "sweater",
  "trousers",
  "coat",
  "blouse",
  "jacket",
  "cardigan",
  "top",
];

function buildSearchQuery(params: SearchParams): string {
  if (params.queryOverride && params.queryOverride.trim()) {
    return params.queryOverride.trim();
  }
  const offset = params.page ?? params.batchOffset ?? 0;

  // Identify categories explicitly rejected via "wrong_category" so we don't query them
  const rejectedCats = new Set<string>();
  const likedStyles: string[] = [];
  if (params.swipes?.length && params.existingProducts?.length) {
    const byId = new Map(params.existingProducts.map((p) => [p.id, p]));
    for (const s of params.swipes) {
      const prod = byId.get(s.productId);
      if (!prod) continue;
      if (s.decision === "pass") {
        const reasons =
          Array.isArray(s.passReasons) && s.passReasons.length > 0
            ? s.passReasons
            : typeof s.passReason === "string"
              ? s.passReason.split(",").map((r) => r.trim())
              : [];
        if (reasons.includes("wrong_category")) {
          if (prod.category) rejectedCats.add(prod.category.toLowerCase());
          if (/\bblazer\b/i.test(prod.name)) rejectedCats.add("blazer");
        }
      } else if (s.decision === "like") {
        for (const t of prod.tags.slice(0, 2)) {
          if (t && !likedStyles.includes(t)) likedStyles.push(t);
        }
      }
    }
  }

  const allowedCategories = CATEGORY_ROTATION.filter(
    (c) => !rejectedCats.has(c) && !rejectedCats.has(`${c}s`)
  );
  const pickedCategory =
    (allowedCategories.length > 0 ? allowedCategories : CATEGORY_ROTATION)[
      offset % (allowedCategories.length > 0 ? allowedCategories.length : CATEGORY_ROTATION.length)
    ];

  // Vibe Decay: after 30 swipes, real swipe likes override initial Gemini image tags.
  // Cold Start Diversity: if no image tags and no likes yet, rotate contrasting aesthetics.
  const swipeCount = params.swipes?.length ?? 0;
  const COLD_START_AESTHETIC_ROTATION = [
    "minimalist",
    "romantic",
    "streetwear",
    "classic",
    "boho",
    "tailored",
  ];
  const initialStyleTokens =
    params.styleTags?.length
      ? params.styleTags
      : params.taste?.boardSummary?.style?.length
        ? params.taste.boardSummary.style
        : [];
  const styleTokens =
    swipeCount >= 30 && likedStyles.length > 0
      ? likedStyles.slice(0, 2)
      : initialStyleTokens.length > 0
        ? initialStyleTokens.slice(0, 2)
        : likedStyles.length > 0
          ? likedStyles.slice(0, 2)
          : [COLD_START_AESTHETIC_ROTATION[offset % COLD_START_AESTHETIC_ROTATION.length]];

  const brands = params.taste?.favoredBrands || [];
  const parts: string[] = ["women"];

  // Alternate between selected brands (even pages) and open multi-brand discovery (odd pages)
  // so users never get stuck in a 4-brand loop (Zara/Aritzia/Alo/Lululemon).
  if (brands.length > 0 && offset % 2 === 0 && offset < brands.length * 2) {
    parts.push(brands[Math.floor(offset / 2) % brands.length]);
  }
  if (styleTokens.length > 0) {
    parts.push(...styleTokens);
  }
  parts.push(pickedCategory);

  return parts.join(" ").trim();
}

/**
 * Channel3 aggregator adapter (v1 API: POST https://api.trychannel3.com/v1/search).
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

  const runSearch = async (
    params: SearchParams
  ): Promise<{ products: NormalizedProduct[]; nextPageToken: string | null }> => {
    const query = buildSearchQuery(params);
    const maxBudgetCents =
      params.maxPriceCents ?? params.taste?.maxBudgetCents ?? null;
    const minBudgetCents = params.taste?.minBudgetCents ?? null;

    const priceFilter: Record<string, number> = {};
    if (typeof maxBudgetCents === "number" && maxBudgetCents > 0) {
      priceFilter.max_price = Math.floor(maxBudgetCents / 100);
    }
    if (typeof minBudgetCents === "number" && minBudgetCents > 0) {
      priceFilter.min_price = Math.floor(minBudgetCents / 100);
    }

    const body: Record<string, unknown> = {
      query,
      limit: params.limit ?? 20,
      filters: {
        availability: ["InStock"],
        ...(Object.keys(priceFilter).length > 0 ? { price: priceFilter } : {}),
      },
    };
    if (params.pageToken) {
      body.page_token = params.pageToken;
    }

    const res = await fetch(`${baseUrl}/v1/search`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      throw new Error(`Channel3 HTTP ${res.status}`);
    }

    const json = (await res.json()) as
      | Channel3RawProduct[]
      | {
          products?: Channel3RawProduct[];
          results?: Channel3RawProduct[];
          next_page_token?: string | null;
        };

    const nextPageToken =
      !Array.isArray(json) && typeof json.next_page_token === "string"
        ? json.next_page_token
        : null;

    const rawList: Channel3RawProduct[] = Array.isArray(json)
      ? json
      : Array.isArray(json.products)
        ? json.products
        : Array.isArray(json.results)
          ? json.results
          : [];

    const out: NormalizedProduct[] = [];
    for (const p of rawList) {
      const offer = extractOffer(p);
      const productUrl =
        offer?.url || p.affiliate_url || p.url || p.product_url || "";
      const priceCents = extractPriceCents(p, offer);
      const title = (p.title || p.name || "").trim();
      if (!productUrl || !title || priceCents <= 0) continue;

      // Strictly enforce budget limits BEFORE ranking
      if (
        typeof maxBudgetCents === "number" &&
        maxBudgetCents > 0 &&
        priceCents > maxBudgetCents
      ) {
        continue;
      }
      if (
        typeof minBudgetCents === "number" &&
        minBudgetCents > 0 &&
        priceCents < minBudgetCents
      ) {
        continue;
      }

      const primaryBrand =
        p.brands?.[0]?.name || p.brand_name || p.brand || "";
      const domainLabel = offer?.domain
        ? offer.domain.replace(/^www\./, "").split(".")[0]
        : "";
      const retailer = (
        primaryBrand ||
        p.retailer_name ||
        p.retailer ||
        p.merchant ||
        domainLabel ||
        "Channel3 Partner"
      ).trim();
      const brand = (primaryBrand || retailer).trim().toUpperCase();
      const retailerProductId = String(
        p.id ??
          crypto
            .createHash("sha256")
            .update(productUrl)
            .digest("hex")
            .slice(0, 12)
      );
      const category = extractCategory(p, title);
      const rawCategoryText =
        typeof p.category === "string"
          ? p.category
          : [
              p.category?.slug || "",
              p.category?.title || "",
              ...(p.category?.path?.map((c) => `${c.slug || ""} ${c.title || ""}`) || []),
            ].join(" ");

      // Global Hard Regex Block: permanently drop baby/infant/toddler/kids/newborn,
      // socks, sleepwear, pajamas, underwear, and non-apparel across title, description, category, and age
      if (
        !isAllowedDefaultApparel({
          title,
          description: p.description || "",
          age: p.age || "",
          category,
          tags: Array.isArray(p.tags) ? p.tags : [],
          rawCategoryText,
        })
      ) {
        continue;
      }

      const color = extractColor(p, title);
      const categorySlug =
        typeof rawCategorySlug(p.category) === "string"
          ? rawCategorySlug(p.category)
          : "";
      const tags = Array.from(
        new Set(
          [
            ...(Array.isArray(p.tags) ? p.tags.map(normalizeTag) : []),
            category,
            categorySlug ? normalizeTag(categorySlug) : "",
            color,
            ...(title.toLowerCase().includes("blazer") ? ["blazer", "tailored"] : []),
            ...(Array.isArray(p.materials)
              ? p.materials.slice(0, 2).map((m) => normalizeTag(m.replace(/\d+%\s*/g, "")))
              : []),
          ].filter(Boolean)
        )
      );
      const availabilityStr = String(
        offer?.availability ?? p.availability ?? "InStock"
      ).toLowerCase();
      const inStock = p.in_stock !== false && availabilityStr !== "outofstock";
      const imageUrl = extractImageUrl(p);

      out.push({
        id: `channel3:${retailerProductId}`,
        source: "channel3",
        retailer,
        retailerProductId,
        title: title.toUpperCase(),
        brand,
        priceCents,
        currency: (offer?.price?.currency || p.currency || "USD").toUpperCase(),
        category,
        color,
        tags,
        sizes: extractSizes(p),
        imageUrl,
        // Granted via Channel3 aggregator API terms.
        imagePermission: "aggregator",
        productUrl,
        affiliateUrl: offer?.url ?? p.affiliate_url ?? productUrl,
        inStock,
        shipsToUs: true,
      });
    }

    return { products: out, nextPageToken };
  };

  return {
    name: "channel3",
    async search(params: SearchParams): Promise<NormalizedProduct[]> {
      const { products } = await runSearch(params);
      return products;
    },
    searchWithCursor: runSearch,
  };
}

function rawCategorySlug(category: Channel3RawProduct["category"]): string {
  if (!category) return "";
  if (typeof category === "string") return category;
  return category.slug || category.title || "";
}
