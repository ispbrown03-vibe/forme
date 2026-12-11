import crypto from "node:crypto";
import type { Product, SwipeDecision, TasteProfile } from "./types";

export interface LiveStoreConfig {
  retailer: string;
  brand: string;
  baseUrl: string;
  shipsToUs: boolean;
  inSeededCatalog: boolean;
  styleHints: string[];
  priceTier: "accessible" | "mid" | "mid-high";
}

/**
 * Verified US-shipping Shopify storefronts.
 * Includes both unfamiliar independent brands (inSeededCatalog: false)
 * and existing catalog stores (inSeededCatalog: true) for favorite-brand
 * searches and live stock/price verification.
 */
export const LIVE_SHOPIFY_STORES: LiveStoreConfig[] = [
  // Unfamiliar US-shipping stores outside the existing 11-store Neon catalog
  {
    retailer: "Everlane",
    brand: "EVERLANE",
    baseUrl: "https://www.everlane.com",
    shipsToUs: true,
    inSeededCatalog: false,
    styleHints: ["minimalist", "tailored", "everyday", "structured", "clean", "black", "navy", "neutral"],
    priceTier: "accessible",
  },
  {
    retailer: "Mate the Label",
    brand: "MATE THE LABEL",
    baseUrl: "https://matethelabel.com",
    shipsToUs: true,
    inSeededCatalog: false,
    styleHints: ["minimalist", "everyday", "relaxed", "organic", "casual", "lounge", "neutral"],
    priceTier: "accessible",
  },
  {
    retailer: "Donni",
    brand: "DONNI",
    baseUrl: "https://shopdonni.com",
    shipsToUs: true,
    inSeededCatalog: false,
    styleHints: ["minimalist", "relaxed", "everyday", "cozy", "knitwear", "pants", "dresses"],
    priceTier: "mid",
  },
  {
    retailer: "Alex Mill",
    brand: "ALEX MILL",
    baseUrl: "https://www.alexmill.com",
    shipsToUs: true,
    inSeededCatalog: false,
    styleHints: ["minimalist", "tailored", "workwear", "structured", "jackets", "pants", "knitwear", "navy"],
    priceTier: "mid",
  },
  {
    retailer: "Leset",
    brand: "LESET",
    baseUrl: "https://leset.com",
    shipsToUs: true,
    inSeededCatalog: false,
    styleHints: ["minimalist", "sleek", "evening", "draped", "black", "dresses", "tops", "pants"],
    priceTier: "mid",
  },
  {
    retailer: "Kith",
    brand: "KITH",
    baseUrl: "https://kith.com",
    shipsToUs: true,
    inSeededCatalog: false,
    styleHints: ["streetwear", "minimalist", "boxy", "oversized", "jackets", "tops", "pants"],
    priceTier: "mid",
  },
  {
    retailer: "With Jean",
    brand: "WITH JEAN",
    baseUrl: "https://withjean.com",
    shipsToUs: true,
    inSeededCatalog: false,
    styleHints: ["romantic", "vintage", "colorful", "going-out", "floral", "dresses", "tops", "skirts"],
    priceTier: "mid",
  },
  {
    retailer: "Christy Dawn",
    brand: "CHRISTY DAWN",
    baseUrl: "https://christydawn.com",
    shipsToUs: true,
    inSeededCatalog: false,
    styleHints: ["vintage", "romantic", "boho", "floral", "midi", "dresses", "tops", "skirts"],
    priceTier: "mid-high",
  },
  {
    retailer: "Faithfull the Brand",
    brand: "FAITHFULL THE BRAND",
    baseUrl: "https://faithfullthebrand.com",
    shipsToUs: true,
    inSeededCatalog: false,
    styleHints: ["vintage", "romantic", "boho", "colorful", "linen", "dresses", "tops", "skirts"],
    priceTier: "mid-high",
  },
  {
    retailer: "Staud",
    brand: "STAUD",
    baseUrl: "https://staud.clothing",
    shipsToUs: true,
    inSeededCatalog: false,
    styleHints: ["colorful", "modern", "romantic", "evening", "bold", "dresses", "tops", "skirts"],
    priceTier: "mid-high",
  },
  {
    retailer: "Bec and Bridge",
    brand: "BEC AND BRIDGE",
    baseUrl: "https://www.becandbridge.com",
    shipsToUs: true,
    inSeededCatalog: false,
    styleHints: ["evening", "sleek", "romantic", "draped", "midi", "dresses", "skirts"],
    priceTier: "mid-high",
  },
  {
    retailer: "Cuyana",
    brand: "CUYANA",
    baseUrl: "https://cuyana.com",
    shipsToUs: true,
    inSeededCatalog: false,
    styleHints: ["minimalist", "tailored", "structured", "coats", "knitwear", "dresses"],
    priceTier: "mid-high",
  },

  // Existing seeded catalog stores (for favorite-brand live search + fresh stock checks)
  {
    retailer: "The Frankie Shop",
    brand: "THE FRANKIE SHOP",
    baseUrl: "https://thefrankieshop.com",
    shipsToUs: true,
    inSeededCatalog: true,
    styleHints: ["minimalist", "tailored", "oversized", "structured", "jackets", "coats", "pants"],
    priceTier: "mid",
  },
  {
    retailer: "St. Agni",
    brand: "ST. AGNI",
    baseUrl: "https://www.st-agni.com",
    shipsToUs: true,
    inSeededCatalog: true,
    styleHints: ["minimalist", "sleek", "tailored", "black", "knitwear", "pants", "dresses"],
    priceTier: "mid-high",
  },
  {
    retailer: "Dissh",
    brand: "DISSH",
    baseUrl: "https://dissh.com",
    shipsToUs: true,
    inSeededCatalog: true,
    styleHints: ["minimalist", "linen", "tailored", "neutral", "dresses", "coats", "tops"],
    priceTier: "mid",
  },
  {
    retailer: "Alo Yoga",
    brand: "ALO YOGA",
    baseUrl: "https://www.aloyoga.com",
    shipsToUs: true,
    inSeededCatalog: true,
    styleHints: ["minimalist", "activewear", "athleisure", "jackets", "knitwear", "pants"],
    priceTier: "accessible",
  },
  {
    retailer: "Taylor Stitch",
    brand: "TAYLOR STITCH",
    baseUrl: "https://www.taylorstitch.com",
    shipsToUs: true,
    inSeededCatalog: true,
    styleHints: ["workwear", "tailored", "masculine", "jackets", "pants", "tops", "knitwear"],
    priceTier: "accessible",
  },
  {
    retailer: "Princess Polly US",
    brand: "PRINCESS POLLY",
    baseUrl: "https://us.princesspolly.com",
    shipsToUs: true,
    inSeededCatalog: true,
    styleHints: ["going-out", "colorful", "romantic", "trendy", "dresses", "tops", "skirts"],
    priceTier: "accessible",
  },
  {
    retailer: "Marine Layer",
    brand: "MARINE LAYER",
    baseUrl: "https://www.marinelayer.com",
    shipsToUs: true,
    inSeededCatalog: true,
    styleHints: ["casual", "everyday", "relaxed", "knitwear", "tops", "pants", "dresses"],
    priceTier: "accessible",
  },
  {
    retailer: "Lisa Says Gah",
    brand: "LISA SAYS GAH",
    baseUrl: "https://lisasaysgah.com",
    shipsToUs: true,
    inSeededCatalog: true,
    styleHints: ["vintage", "colorful", "romantic", "boho", "dresses", "tops", "skirts", "knitwear"],
    priceTier: "accessible",
  },
  {
    retailer: "Farm Rio",
    brand: "FARM RIO",
    baseUrl: "https://farmrio.com",
    shipsToUs: true,
    inSeededCatalog: true,
    styleHints: ["colorful", "boho", "romantic", "vintage", "floral", "dresses", "tops", "skirts"],
    priceTier: "mid",
  },
  {
    retailer: "Dôen",
    brand: "DÔEN",
    baseUrl: "https://www.shopdoen.com",
    shipsToUs: true,
    inSeededCatalog: true,
    styleHints: ["romantic", "vintage", "boho", "dresses", "tops", "knitwear", "skirts"],
    priceTier: "mid-high",
  },
  {
    retailer: "Vici Collection",
    brand: "VICI COLLECTION",
    baseUrl: "https://www.vicicollection.com",
    shipsToUs: true,
    inSeededCatalog: true,
    styleHints: ["romantic", "boho", "everyday", "dresses", "tops", "knitwear", "skirts"],
    priceTier: "accessible",
  },
];

const FRESHNESS_MS = 24 * 60 * 60 * 1000; // 24 hours
const FETCH_TIMEOUT_MS = 3800;

export function isVerificationFresh(sizeVerifiedAt?: string): boolean {
  if (!sizeVerifiedAt) return false;
  const ts = Date.parse(sizeVerifiedAt);
  if (!Number.isFinite(ts)) return false;
  return Date.now() - ts < FRESHNESS_MS;
}

/**
 * Normalizes a raw size label from Shopify variants or user input into a canonical token.
 * Examples: "Small" -> "S", "X-Small" -> "XS", "US 6" -> "6", "S (4-6)" -> "S", "M/L" -> "M"
 */
export function normalizeSizeToken(raw: string): string {
  const cleaned = raw
    .trim()
    .toUpperCase()
    .replace(/\s*\([^)]*\)/g, "") // strip "(4-6)", "(PETITE)"
    .replace(/^US\s+/i, "")
    .replace(/^SIZE\s+/i, "")
    .trim();

  if (!cleaned) return "";

  const exactMap: Record<string, string> = {
    "XX-SMALL": "XXS",
    "2XS": "XXS",
    "XXS": "XXS",
    "X-SMALL": "XS",
    "EXTRA SMALL": "XS",
    "XS": "XS",
    "SMALL": "S",
    "SM": "S",
    "S": "S",
    "MEDIUM": "M",
    "MED": "M",
    "MD": "M",
    "M": "M",
    "LARGE": "L",
    "LG": "L",
    "L": "L",
    "X-LARGE": "XL",
    "EXTRA LARGE": "XL",
    "XL": "XL",
    "XX-LARGE": "XXL",
    "2XL": "XXL",
    "XXL": "XXL",
    "3XL": "3XL",
    "ONE SIZE": "OS",
    "O/S": "OS",
    "OS": "OS",
  };

  if (exactMap[cleaned]) return exactMap[cleaned];

  // Numeric clothing / waist sizes (00, 0, 2, 4, 6, 8, 10, 12, 14, 16, 23..36)
  if (/^(00|0|2|4|6|8|10|12|14|16|18|20|2[3-9]|3[0-6])$/.test(cleaned)) {
    return cleaned;
  }

  return "";
}

/**
 * Checks whether a product's confirmed in-stock availableSizes satisfies a requested size.
 * Strict: if availableSizes is empty/unverified, returns false.
 */
export function matchesRequestedSize(
  availableSizes: string[] | undefined,
  requestedSize: string | undefined
): boolean {
  const req = normalizeSizeToken(requestedSize || "");
  if (!req) return true; // No size filter requested
  if (!Array.isArray(availableSizes) || availableSizes.length === 0) {
    return false;
  }
  const normalized = new Set(
    availableSizes.map((s) => normalizeSizeToken(s)).filter(Boolean)
  );
  return normalized.has(req);
}

interface ShopifyProductJs {
  id?: number | string;
  title?: string;
  handle?: string;
  vendor?: string;
  type?: string;
  price?: number;
  available?: boolean;
  featured_image?: string;
  images?: string[];
  url?: string;
  tags?: string[] | string;
  options?: Array<string | { name?: string; position?: number }>;
  variants?: Array<{
    title?: string;
    option1?: string | null;
    option2?: string | null;
    option3?: string | null;
    available?: boolean;
    price?: number;
  }>;
}

/**
 * Extracts confirmed in-stock size tokens from a Shopify `/products/<handle>.js` payload.
 */
export function extractAvailableSizesFromShopifyJs(
  data: ShopifyProductJs
): string[] {
  const variants = Array.isArray(data.variants) ? data.variants : [];
  if (variants.length === 0) return [];

  // Determine which option slot (0, 1, or 2) represents Size
  let sizeOptionIdx = -1;
  const options = Array.isArray(data.options) ? data.options : [];
  for (let i = 0; i < options.length; i += 1) {
    const opt = options[i];
    const name = typeof opt === "string" ? opt : opt?.name || "";
    if (/size/i.test(name)) {
      sizeOptionIdx = i;
      break;
    }
  }

  const sizes = new Set<string>();
  for (const v of variants) {
    if (v.available !== true) continue;

    const opts = [v.option1, v.option2, v.option3].filter(
      (x): x is string => typeof x === "string" && x.trim().length > 0
    );

    if (sizeOptionIdx >= 0 && opts[sizeOptionIdx]) {
      const tok = normalizeSizeToken(opts[sizeOptionIdx]);
      if (tok) sizes.add(tok);
      continue;
    }

    // Fallback: inspect option slots or variant title parts for recognized size tokens
    let found = false;
    for (const o of opts) {
      const tok = normalizeSizeToken(o);
      if (tok) {
        sizes.add(tok);
        found = true;
      }
    }
    if (!found && v.title) {
      for (const part of v.title.split("/")) {
        const tok = normalizeSizeToken(part);
        if (tok) sizes.add(tok);
      }
    }
  }

  return Array.from(sizes);
}

const COLOR_KEYWORDS: Array<[string, string]> = [
  ["emerald", "emerald"],
  ["plum", "plum"],
  ["burgundy", "burgundy"],
  ["bordeaux", "burgundy"],
  ["wine", "burgundy"],
  ["maroon", "burgundy"],
  ["crimson", "red"],
  ["cherry", "red"],
  ["red", "red"],
  ["navy", "navy"],
  ["cobalt", "cobalt"],
  ["indigo", "navy"],
  ["blue", "blue"],
  ["charcoal", "charcoal"],
  ["slate", "grey"],
  ["grey", "grey"],
  ["gray", "grey"],
  ["black", "black"],
  ["onyx", "black"],
  ["espresso", "brown"],
  ["chocolate", "brown"],
  ["mocha", "brown"],
  ["brown", "brown"],
  ["camel", "tan"],
  ["tan", "tan"],
  ["khaki", "tan"],
  ["beige", "beige"],
  ["sand", "beige"],
  ["ivory", "ivory"],
  ["cream", "cream"],
  ["ecru", "cream"],
  ["white", "white"],
  ["olive", "olive"],
  ["sage", "sage"],
  ["forest", "green"],
  ["green", "green"],
  ["yellow", "yellow"],
  ["mustard", "yellow"],
  ["butter", "yellow"],
  ["pink", "pink"],
  ["blush", "pink"],
  ["rose", "pink"],
  ["coral", "coral"],
  ["lavender", "lavender"],
  ["lilac", "lavender"],
];

function detectColor(text: string): string {
  const padded = ` ${text.toLowerCase().replace(/[^a-z0-9]+/g, " ")} `;
  for (const [kw, canonical] of COLOR_KEYWORDS) {
    if (padded.includes(` ${kw} `)) return canonical;
  }
  return "neutral";
}

function detectCategory(title: string, productType: string): string {
  const combined = ` ${title} ${productType} `.toLowerCase();
  if (/\b(dress|gown|jumpsuit|romper)\b/.test(combined)) return "dresses";
  if (/\b(skirt|skort)\b/.test(combined)) return "skirts";
  if (/\b(coat|trench|overcoat|parka)\b/.test(combined)) return "coats";
  if (/\b(blazer|jacket|moto|bomber|vest)\b/.test(combined)) return "jackets";
  if (/\b(jean|denim)\b/.test(combined)) return "denim";
  if (/\b(pant|trouser|chino|wide leg|legging|short)\b/.test(combined)) return "pants";
  if (/\b(sweater|knit|cardigan|cashmere|pullover|turtleneck|hoodie|crewneck)\b/.test(combined))
    return "knitwear";
  if (/\b(boot|shoe|loafer|heel|sandal|sneaker|flat|mule)\b/.test(combined)) return "shoes";
  if (/\b(bag|tote|clutch|crossbody|purse)\b/.test(combined)) return "bags";
  if (/\b(top|shirt|blouse|tee|t-shirt|tank|camisole|bodysuit|polo)\b/.test(combined))
    return "tops";
  return "tops";
}

function normalizeImageUrl(raw?: string): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  if (trimmed.startsWith("//")) return `https:${trimmed}`;
  if (trimmed.startsWith("https://")) return trimmed;
  if (trimmed.startsWith("http://")) return trimmed.replace(/^http:\/\//, "https://");
  return "";
}

async function fetchJsonWithTimeout<T>(url: string, timeoutMs = FETCH_TIMEOUT_MS): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; FORME/1.0)",
        Accept: "application/json",
      },
      redirect: "follow",
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Verifies a single Shopify product URL via `/products/<handle>.js` and returns
 * a verified Product record (or null if unavailable, missing image/price, or invalid).
 */
export async function verifyShopifyProductHandle(
  store: LiveStoreConfig,
  handle: string
): Promise<Product | null> {
  const cleanHandle = handle.replace(/^\/+|\/+$/g, "").split("?")[0];
  if (!cleanHandle) return null;

  const jsUrl = `${store.baseUrl}/products/${cleanHandle}.js`;
  const data = await fetchJsonWithTimeout<ShopifyProductJs>(jsUrl);
  if (!data || !data.title || data.available === false) return null;

  const priceCents = typeof data.price === "number" ? Math.round(data.price) : 0;
  if (priceCents <= 0) return null;

  const imageUrl =
    normalizeImageUrl(data.featured_image) ||
    normalizeImageUrl(Array.isArray(data.images) ? data.images[0] : "");
  if (!imageUrl) return null;

  const availableSizes = extractAvailableSizesFromShopifyJs(data);
  const category = detectCategory(data.title, data.type || "");
  const color = detectColor(`${data.title} ${data.type || ""}`);

  const rawTags = Array.isArray(data.tags)
    ? data.tags
    : typeof data.tags === "string"
      ? data.tags.split(",")
      : [];

  const tagSet = new Set<string>([
    ...store.styleHints,
    category,
    color,
  ]);
  for (const t of rawTags) {
    const clean = t.trim().toLowerCase();
    if (clean && clean.length <= 24 && !clean.includes(":") && !clean.includes("_")) {
      tagSet.add(clean);
    }
  }

  const nowIso = new Date().toISOString();
  const canonicalUrl = `${store.baseUrl}/products/${cleanHandle}`;
  const stableId = `live_${crypto
    .createHash("sha256")
    .update(`${store.retailer.toLowerCase()}::${cleanHandle}`)
    .digest("hex")
    .slice(0, 16)}`;

  return {
    id: stableId,
    retailer: store.retailer,
    retailerItemKey: cleanHandle,
    canonicalUrl,
    brand: store.brand,
    name: data.title.trim(),
    imageUrl,
    priceCents,
    currency: "USD",
    category,
    color,
    tags: Array.from(tagSet).slice(0, 14),
    active: true,
    shipsToUs: store.shipsToUs,
    shippingVerifiedAt: nowIso.slice(0, 10),
    priceCheckedAt: nowIso.slice(0, 10),
    isDemo: false,
    availableSizes,
    sizeVerifiedAt: nowIso,
    discoverySource: store.inSeededCatalog ? "catalog" : "live_discovery",
  };
}

/**
 * Live-verifies size stock & current USD price for existing Neon catalog products
 * whose verification timestamp is missing or older than 24h.
 */
export async function verifyExistingProductsLive(
  products: Product[],
  maxToCheck = 14
): Promise<
  Array<{
    id: string;
    priceCents?: number;
    availableSizes: string[];
    sizeVerifiedAt: string;
    active?: boolean;
  }>
> {
  const stale = products
    .filter((p) => !isVerificationFresh(p.sizeVerifiedAt) && p.canonicalUrl.includes("/products/"))
    .slice(0, maxToCheck);

  if (stale.length === 0) return [];

  const results = await Promise.all(
    stale.map(async (p) => {
      const base = p.canonicalUrl.split("?")[0].replace(/\/+$/, "");
      const jsUrl = `${base}.js`;
      const data = await fetchJsonWithTimeout<ShopifyProductJs>(jsUrl, 3200);
      if (!data) return null;
      const availableSizes = extractAvailableSizesFromShopifyJs(data);
      const priceCents =
        typeof data.price === "number" && data.price > 0
          ? Math.round(data.price)
          : undefined;
      return {
        id: p.id,
        priceCents,
        availableSizes,
        sizeVerifiedAt: new Date().toISOString(),
        active: data.available === false ? false : true,
      };
    })
  );

  return results.filter((r): r is NonNullable<typeof r> => r !== null);
}

/**
 * Selects which Shopify stores to search live for a shopper:
 * - Includes matching favorite-brand stores (up to 2)
 * - Always includes unfamiliar stores outside the existing catalog (3-4 stores)
 *   matched to the shopper's style tags, colors, and budget tier.
 */
function pickStoresForShopper(
  taste: TasteProfile,
  recentLikedTags: string[],
  batchOffset: number
): LiveStoreConfig[] {
  const favSet = new Set(taste.favoredBrands.map((b) => b.toUpperCase()));
  const prefTokens = new Set<string>([
    ...Object.keys(taste.boardTags).filter((k) => !k.startsWith("brand:") && taste.boardTags[k] > 0),
    ...taste.boardSummary.style,
    ...taste.boardSummary.category,
    ...taste.boardSummary.color,
    ...recentLikedTags,
  ]);
  const lowBudget =
    typeof taste.maxBudgetCents === "number" && taste.maxBudgetCents <= 16000;

  const scoreStore = (s: LiveStoreConfig): number => {
    let score = 0;
    for (const h of s.styleHints) {
      if (prefTokens.has(h)) score += 2;
    }
    if (lowBudget && s.priceTier === "accessible") score += 3;
    if (lowBudget && s.priceTier === "mid") score += 1.5;
    if (lowBudget && s.priceTier === "mid-high") score -= 1.5;
    return score;
  };

  const favoriteStores = LIVE_SHOPIFY_STORES.filter((s) => favSet.has(s.brand)).slice(0, 2);
  const unfamiliarStores = LIVE_SHOPIFY_STORES.filter(
    (s) => !s.inSeededCatalog && !favSet.has(s.brand)
  ).sort((a, b) => scoreStore(b) - scoreStore(a));

  // Rotate unfamiliar stores on "Show me more" (batchOffset > 0) so fresh stores appear
  const start = (batchOffset * 2) % Math.max(1, unfamiliarStores.length);
  const rotatedUnfamiliar = [
    ...unfamiliarStores.slice(start),
    ...unfamiliarStores.slice(0, start),
  ];

  const picked: LiveStoreConfig[] = [];
  for (const s of rotatedUnfamiliar.slice(0, 4)) picked.push(s);
  for (const s of favoriteStores) {
    if (!picked.some((p) => p.retailer === s.retailer)) picked.push(s);
  }
  return picked.slice(0, 6);
}

/**
 * Builds 1-2 short search queries from the shopper's style profile and recent likes.
 */
function buildSearchQueries(
  taste: TasteProfile,
  recentLikedTags: string[],
  batchOffset: number
): string[] {
  const categories = taste.boardSummary.category.length > 0
    ? taste.boardSummary.category
    : ["dress", "sweater", "jacket", "top", "pant"];
  const colors = taste.boardSummary.color;

  const queries: string[] = [];
  const catIdx = batchOffset % categories.length;
  const primaryCat = categories[catIdx].replace(/s$/, ""); // "dresses" -> "dress"
  const secondaryCat =
    categories[(catIdx + 1) % categories.length]?.replace(/s$/, "") || "top";

  if (colors.length > 0) {
    const color = colors[batchOffset % colors.length];
    queries.push(`${color} ${primaryCat}`);
  } else {
    queries.push(primaryCat);
  }

  if (secondaryCat !== primaryCat) {
    queries.push(secondaryCat);
  } else if (recentLikedTags.length > 0) {
    queries.push(recentLikedTags[0]);
  } else {
    queries.push("knit");
  }

  return Array.from(new Set(queries)).slice(0, 2);
}

interface SuggestResponse {
  resources?: {
    results?: {
      products?: Array<{
        handle?: string;
        url?: string;
        price?: string;
      }>;
    };
  };
}

/**
 * Runs ONE live product discovery pass across verified US-shipping Shopify stores
 * (including unfamiliar stores outside the existing catalog), verifies each
 * candidate's real image, listed USD price, direct product URL, US shipping,
 * and live per-size stock availability via `/products/<handle>.js`.
 */
export async function runLiveProductDiscovery(params: {
  taste: TasteProfile;
  swipes: SwipeDecision[];
  existingProducts: Product[];
  excludeIds?: Set<string>;
  batchOffset?: number;
}): Promise<{
  discovered: Product[];
  storesQueried: string[];
  queriesUsed: string[];
}> {
  const batchOffset = params.batchOffset ?? 0;
  const byId = new Map(params.existingProducts.map((p) => [p.id, p]));
  const seenUrls = new Set(params.existingProducts.map((p) => p.canonicalUrl.toLowerCase()));

  // Recent liked tags from swipe history to steer "Show me more"
  const recentLikedTags: string[] = [];
  const recentLikes = params.swipes
    .filter((s) => s.decision === "like")
    .slice(-5);
  for (const s of recentLikes) {
    const p = byId.get(s.productId);
    if (p) {
      if (p.category) recentLikedTags.push(p.category.replace(/s$/, ""));
      if (p.color && p.color !== "neutral") recentLikedTags.push(p.color);
    }
  }

  const stores = pickStoresForShopper(params.taste, recentLikedTags, batchOffset);
  const queries = buildSearchQueries(params.taste, recentLikedTags, batchOffset);

  // Step 1: Search each store via Shopify predictive search (/search/suggest.json)
  const candidateHandles: Array<{ store: LiveStoreConfig; handle: string }> = [];
  const seenHandles = new Set<string>();

  await Promise.all(
    stores.map(async (store) => {
      for (const q of queries) {
        const suggestUrl = `${store.baseUrl}/search/suggest.json?q=${encodeURIComponent(
          q
        )}&resources[type]=product&resources[limit]=4`;
        const res = await fetchJsonWithTimeout<SuggestResponse>(suggestUrl, 3200);
        const items = res?.resources?.results?.products ?? [];
        for (const item of items) {
          const handle =
            item.handle ||
            (item.url?.includes("/products/")
              ? item.url.split("/products/")[1].split("?")[0]
              : "");
          if (!handle) continue;
          const key = `${store.retailer.toLowerCase()}::${handle}`;
          if (seenHandles.has(key)) continue;
          const canonical = `${store.baseUrl}/products/${handle}`.toLowerCase();
          if (seenUrls.has(canonical)) continue;
          seenHandles.add(key);
          candidateHandles.push({ store, handle });
          if (candidateHandles.filter((c) => c.store.retailer === store.retailer).length >= 4) {
            break;
          }
        }
      }
    })
  );

  // Step 2: Live-verify up to 16 candidate products in parallel via /products/<handle>.js
  const verified = await Promise.all(
    candidateHandles.slice(0, 16).map(({ store, handle }) =>
      verifyShopifyProductHandle(store, handle)
    )
  );

  const discovered = verified.filter((p): p is Product => {
    if (!p) return false;
    if (params.excludeIds?.has(p.id)) return false;
    return true;
  });

  return {
    discovered,
    storesQueried: stores.map((s) => s.retailer),
    queriesUsed: queries,
  };
}
