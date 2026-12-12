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
  extendedSizes?: boolean;
}

/**
 * Verified US-shipping Shopify storefronts.
 * Includes both unfamiliar independent brands (inSeededCatalog: false)
 * and existing catalog stores (inSeededCatalog: true), plus size-inclusive
 * US-shipping stores carrying US size 14–20 and 1X–3X.
 */
export const LIVE_SHOPIFY_STORES: LiveStoreConfig[] = [
  // Accessible & trendy US-shipping stores (Edikted, Peppermayo US)
  {
    retailer: "Edikted",
    brand: "EDIKTED",
    baseUrl: "https://edikted.com",
    shipsToUs: true,
    inSeededCatalog: false,
    styleHints: ["trendy", "casual", "streetwear", "going-out", "y2k", "edgy", "relaxed", "everyday"],
    priceTier: "accessible",
    extendedSizes: true,
  },
  {
    retailer: "Peppermayo US",
    brand: "PEPPERMAYO",
    baseUrl: "https://us.peppermayo.com",
    shipsToUs: true,
    inSeededCatalog: false,
    styleHints: ["trendy", "going-out", "romantic", "colorful", "evening", "vintage"],
    priceTier: "accessible",
  },
  // Classic, preppy, coastal & timeless minimalist stores (Faherty, Tuckernuck, AYR, Hill House Home)
  {
    retailer: "Faherty",
    brand: "FAHERTY",
    baseUrl: "https://fahertybrand.com",
    shipsToUs: true,
    inSeededCatalog: false,
    styleHints: ["classic", "casual", "preppy", "relaxed", "everyday", "coastal", "timeless"],
    priceTier: "mid-high",
    extendedSizes: true,
  },
  {
    retailer: "Tuckernuck",
    brand: "TUCKERNUCK",
    baseUrl: "https://tnuck.com",
    shipsToUs: true,
    inSeededCatalog: false,
    styleHints: ["classic", "preppy", "tailored", "timeless", "romantic", "structured", "colorful"],
    priceTier: "mid-high",
    extendedSizes: true,
  },
  {
    retailer: "AYR",
    brand: "AYR",
    baseUrl: "https://www.ayr.com",
    shipsToUs: true,
    inSeededCatalog: false,
    styleHints: ["classic", "minimalist", "tailored", "clean", "everyday", "timeless", "denim"],
    priceTier: "mid",
  },
  {
    retailer: "Hill House Home",
    brand: "HILL HOUSE HOME",
    baseUrl: "https://www.hillhousehome.com",
    shipsToUs: true,
    inSeededCatalog: false,
    styleHints: ["romantic", "classic", "preppy", "vintage", "feminine", "colorful"],
    priceTier: "mid-high",
    extendedSizes: true,
  },
  // Size-inclusive & unfamiliar US-shipping stores outside the existing 11-store Neon catalog
  {
    retailer: "Gorjana",
    brand: "GORJANA",
    baseUrl: "https://www.gorjana.com",
    shipsToUs: true,
    inSeededCatalog: false,
    styleHints: ["minimalist", "romantic", "vintage", "boho", "everyday", "sleek", "jewelry", "accessories", "gold"],
    priceTier: "accessible",
    extendedSizes: true,
  },
  {
    retailer: "Universal Standard",
    brand: "UNIVERSAL STANDARD",
    baseUrl: "https://www.universalstandard.com",
    shipsToUs: true,
    inSeededCatalog: false,
    styleHints: ["minimalist", "tailored", "everyday", "clean", "structured", "modern", "relaxed"],
    priceTier: "accessible",
    extendedSizes: true,
  },
  {
    retailer: "Good American",
    brand: "GOOD AMERICAN",
    baseUrl: "https://www.goodamerican.com",
    shipsToUs: true,
    inSeededCatalog: false,
    styleHints: ["sleek", "modern", "minimalist", "going-out", "streetwear", "denim", "evening"],
    priceTier: "accessible",
    extendedSizes: true,
  },
  {
    retailer: "Nooworks",
    brand: "NOOWORKS",
    baseUrl: "https://nooworks.com",
    shipsToUs: true,
    inSeededCatalog: false,
    styleHints: ["colorful", "vintage", "boho", "floral", "romantic", "retro", "bold", "dresses", "tops"],
    priceTier: "accessible",
    extendedSizes: true,
  },
  {
    retailer: "Big Bud Press",
    brand: "BIG BUD PRESS",
    baseUrl: "https://bigbudpress.com",
    shipsToUs: true,
    inSeededCatalog: false,
    styleHints: ["vintage", "colorful", "retro", "workwear", "streetwear", "boxy", "pants", "tops"],
    priceTier: "mid",
    extendedSizes: true,
  },
  {
    retailer: "Everlane",
    brand: "EVERLANE",
    baseUrl: "https://www.everlane.com",
    shipsToUs: true,
    inSeededCatalog: false,
    styleHints: ["minimalist", "tailored", "everyday", "structured", "clean"],
    priceTier: "accessible",
    extendedSizes: true,
  },
  {
    retailer: "Mate the Label",
    brand: "MATE THE LABEL",
    baseUrl: "https://matethelabel.com",
    shipsToUs: true,
    inSeededCatalog: false,
    styleHints: ["minimalist", "everyday", "relaxed", "organic", "casual", "lounge"],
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
    styleHints: ["minimalist", "tailored", "workwear", "structured", "jackets", "pants", "knitwear"],
    priceTier: "mid",
  },
  {
    retailer: "Leset",
    brand: "LESET",
    baseUrl: "https://leset.com",
    shipsToUs: true,
    inSeededCatalog: false,
    styleHints: ["minimalist", "sleek", "evening", "draped", "dresses", "tops", "pants"],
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
    extendedSizes: true,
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

  // Existing seeded catalog stores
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
    extendedSizes: true,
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
    extendedSizes: true,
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
 * Normalizes a raw size label from Shopify variants or user input into one or more
 * canonical size tokens.
 * Handles standard letters (XXS..XXL), extended plus (1X..3X), US numeric (00..24),
 * and Universal Standard's explicit US numeric ranges like "S_14-16" -> ["14", "16"].
 */
export function normalizeSizeTokens(raw: string): string[] {
  const upper = raw.trim().toUpperCase();
  if (!upper) return [];

  // Universal Standard explicit numeric range format: e.g. "S_14-16", "M_18-20", "4XS_00-0"
  const usRangeMatch = upper.match(/_(\d{1,2})-(\d{1,2})\b/);
  if (usRangeMatch) {
    const low = usRangeMatch[1];
    const high = usRangeMatch[2];
    const tokens = [low, high].filter((t) =>
      /^(00|0|2|4|6|8|10|12|14|16|18|20|22|24|26|28)$/.test(t)
    );
    if (tokens.length > 0) return Array.from(new Set(tokens));
  }

  const cleaned = upper
    .replace(/\s*\([^)]*\)/g, "") // strip "(4-6)", "(PETITE)"
    .replace(/^US\s+/i, "")
    .replace(/^SIZE\s+/i, "")
    .replace(/W$/, "") // "16W" -> "16"
    .trim();

  if (!cleaned) return [];

  const exactMap: Record<string, string[]> = {
    "XX-SMALL": ["XXS"],
    "2XS": ["XXS"],
    "XXS": ["XXS"],
    "X-SMALL": ["XS"],
    "EXTRA SMALL": ["XS"],
    "XS": ["XS"],
    "SMALL": ["S"],
    "SM": ["S"],
    "S": ["S"],
    "MEDIUM": ["M"],
    "MED": ["M"],
    "MD": ["M"],
    "M": ["M"],
    "LARGE": ["L"],
    "LG": ["L"],
    "L": ["L"],
    "X-LARGE": ["XL"],
    "EXTRA LARGE": ["XL"],
    "XL": ["XL"],
    "XX-LARGE": ["XXL"],
    "2XL": ["XXL", "2X"],
    "XXL": ["XXL"],
    "0XL": ["XL"],
    "1XL": ["1X"],
    "1X": ["1X"],
    "2X": ["2X"],
    "3XL": ["3X"],
    "3X": ["3X"],
    "4XL": ["4X"],
    "4X": ["4X"],
    "5X": ["5X"],
    "ONE SIZE": ["OS"],
    "O/S": ["OS"],
    "OS": ["OS"],
  };

  if (exactMap[cleaned]) return exactMap[cleaned];

  // Numeric clothing / waist sizes (00, 0..24, 23..36)
  if (/^(00|0|2|4|6|8|10|12|14|16|18|20|22|24|2[3-9]|3[0-6])$/.test(cleaned)) {
    return [cleaned];
  }

  // Explicit numeric range like "14-16" or "16/18"
  const rangeMatch = cleaned.match(/^(00|0|2|4|6|8|10|12|14|16|18|20)[-/](0|2|4|6|8|10|12|14|16|18|20|22)$/);
  if (rangeMatch) {
    return [rangeMatch[1], rangeMatch[2]];
  }

  return [];
}

export function normalizeSizeToken(raw: string): string {
  return normalizeSizeTokens(raw)[0] || "";
}

/**
 * Checks whether a product's confirmed in-stock availableSizes satisfies a requested size.
 * Strict: if availableSizes is empty/unverified, returns false.
 */
export function matchesRequestedSize(
  availableSizes: string[] | undefined,
  requestedSize: string | undefined
): boolean {
  const reqTokens = normalizeSizeTokens(requestedSize || "");
  if (reqTokens.length === 0) return true; // No size filter requested
  if (!Array.isArray(availableSizes) || availableSizes.length === 0) {
    return false;
  }
  const normalized = new Set<string>();
  for (const s of availableSizes) {
    for (const tok of normalizeSizeTokens(s)) {
      normalized.add(tok);
    }
  }
  return reqTokens.some((req) => normalized.has(req));
}

export function getCurrentSeason(now = new Date()): "winter" | "spring" | "summer" | "fall" {
  const month = now.getMonth(); // 0=Jan..11=Dec
  if (month === 11 || month <= 1) return "winter";
  if (month >= 2 && month <= 4) return "spring";
  if (month >= 5 && month <= 7) return "summer";
  return "fall";
}

export const UNSIZED_ACCESSORY_CATEGORIES = new Set([
  "bags",
  "jewelry",
  "belts",
  "sunglasses",
  "accessories",
]);

export function isUnsizedAccessory(product: { category?: string; name?: string }): boolean {
  const cat = (product.category || "").trim().toLowerCase();
  if (UNSIZED_ACCESSORY_CATEGORIES.has(cat)) return true;
  return false;
}

function isExtendedSizeRequest(size: string): boolean {
  const tok = normalizeSizeToken(size);
  return ["14", "16", "18", "20", "22", "24", "XXL", "1X", "2X", "3X"].includes(tok);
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
    featured_image?: { src?: string } | null;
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
      for (const tok of normalizeSizeTokens(opts[sizeOptionIdx])) {
        sizes.add(tok);
      }
      continue;
    }

    let found = false;
    for (const o of opts) {
      const toks = normalizeSizeTokens(o);
      if (toks.length > 0) {
        toks.forEach((t) => sizes.add(t));
        found = true;
      }
    }
    if (!found && v.title) {
      for (const part of v.title.split("/")) {
        for (const tok of normalizeSizeTokens(part)) {
          sizes.add(tok);
        }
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
  ["noir", "black"],
  ["jet", "black"],
  ["espresso", "espresso"],
  ["chocolate", "espresso"],
  ["mocha", "espresso"],
  ["cocoa", "espresso"],
  ["dark brown", "espresso"],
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
  if (/\b(sunglass|eyewear|shades)\b/.test(combined)) return "sunglasses";
  if (/\b(necklace|earring|bracelet|anklet|pendant|hoop|cuff|jewelry|jewellery|choker|locket)\b/.test(combined))
    return "jewelry";
  if (/\b(bag|tote|clutch|crossbody|purse|handbag|satchel|backpack|wallet|pouch)\b/.test(combined))
    return "bags";
  if (/\b(dress|gown|jumpsuit|romper)\b/.test(combined)) return "dresses";
  if (/\b(skirt|skort)\b/.test(combined)) return "skirts";
  if (/\b(short|shorts)\b/.test(combined)) return "pants";
  if (/\b(coat|trench|overcoat|parka|puffer)\b/.test(combined)) return "coats";
  if (/\b(blazer|jacket|moto|bomber|vest)\b/.test(combined)) return "jackets";
  if (/\b(jean|denim)\b/.test(combined)) return "denim";
  if (/\b(pant|trouser|chino|wide leg|legging)\b/.test(combined)) return "pants";
  if (/\b(sweater|knit|cardigan|cashmere|pullover|turtleneck|hoodie|crewneck)\b/.test(combined))
    return "knitwear";
  if (/\b(boot|shoe|loafer|heel|sandal|sneaker|flat|mule)\b/.test(combined)) return "shoes";
  if (/\b(top|shirt|blouse|tee|t-shirt|tank|camisole|bodysuit|polo)\b/.test(combined))
    return "tops";
  if (/\b(belt)\b/.test(combined)) return "belts";
  if (/\b(scarf|beanie|baseball cap|bucket hat|sun hat|fedora|beret|gloves|headband|hair clip)\b/.test(combined))
    return "accessories";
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
        "User-Agent": "Mozilla/5.0 (compatible; DRESSVO/1.0)",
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

async function verifyImageReachable(imageUrl: string): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const res = await fetch(imageUrl, {
      method: "HEAD",
      headers: { "User-Agent": "Mozilla/5.0 (compatible; DRESSVO/1.0)" },
      redirect: "follow",
      signal: controller.signal,
    });
    if (!res.ok) return false;
    const ct = (res.headers.get("content-type") || "").toLowerCase();
    return ct.startsWith("image/") || ct === "";
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Verifies a single Shopify product URL via `/products/<handle>.js` and aligns
 * photo, listed USD price, and in-stock size availability to the SAME color variant.
 */
export async function verifyShopifyProductHandle(
  store: LiveStoreConfig,
  handle: string,
  preferredColors: string[] = []
): Promise<Product | null> {
  const cleanHandle = handle.replace(/^\/+|\/+$/g, "").split("?")[0];
  if (!cleanHandle) return null;

  const jsUrl = `${store.baseUrl}/products/${cleanHandle}.js`;
  const data = await fetchJsonWithTimeout<ShopifyProductJs>(jsUrl);
  if (!data || !data.title || data.available === false) return null;

  const variants = Array.isArray(data.variants) ? data.variants : [];
  const options = Array.isArray(data.options) ? data.options : [];
  let colorOptionIdx = -1;
  for (let i = 0; i < options.length; i += 1) {
    const opt = options[i];
    const name = typeof opt === "string" ? opt : opt?.name || "";
    if (/colou?r|shade|print/i.test(name)) {
      colorOptionIdx = i;
      break;
    }
  }

  // If product has multiple color variants, pick one consistent color variant
  // (preferring any in-stock color matching preferredColors) so photo, price, and sizes agree.
  let scopedVariants = variants;
  let chosenColorLabel = "";
  if (colorOptionIdx >= 0 && variants.length > 0) {
    const getColorVal = (v: (typeof variants)[number]) => {
      const slots = [v.option1, v.option2, v.option3];
      return (slots[colorOptionIdx] || "").trim();
    };
    const byColor = new Map<string, typeof variants>();
    for (const v of variants) {
      const cVal = getColorVal(v);
      if (!cVal) continue;
      if (!byColor.has(cVal)) byColor.set(cVal, []);
      byColor.get(cVal)!.push(v);
    }
    if (byColor.size > 0) {
      const prefSet = new Set(preferredColors.map((c) => c.toLowerCase()));
      let selectedColorKey = "";
      if (prefSet.size > 0) {
        for (const [cVal, list] of byColor.entries()) {
          if (!list.some((v) => v.available === true)) continue;
          const det = detectColor(cVal);
          if (prefSet.has(det) || prefSet.has(cVal.toLowerCase())) {
            selectedColorKey = cVal;
            break;
          }
        }
      }
      if (!selectedColorKey) {
        for (const [cVal, list] of byColor.entries()) {
          if (list.some((v) => v.available === true)) {
            selectedColorKey = cVal;
            break;
          }
        }
      }
      if (selectedColorKey && byColor.has(selectedColorKey)) {
        scopedVariants = byColor.get(selectedColorKey)!;
        chosenColorLabel = selectedColorKey;
      }
    }
  }

  const availableVariantPrices = scopedVariants
    .filter((v) => v.available === true && typeof v.price === "number" && v.price > 0)
    .map((v) => Math.round(v.price as number));
  const priceCents =
    availableVariantPrices.length > 0
      ? Math.min(...availableVariantPrices)
      : typeof data.price === "number"
        ? Math.round(data.price)
        : 0;
  if (priceCents <= 0) return null;

  const variantImg = scopedVariants.find((v) => v.featured_image?.src)?.featured_image?.src;
  const imageUrl =
    normalizeImageUrl(variantImg) ||
    normalizeImageUrl(data.featured_image) ||
    normalizeImageUrl(Array.isArray(data.images) ? data.images[0] : "");
  if (!imageUrl) return null;

  const imgOk = await verifyImageReachable(imageUrl);
  if (!imgOk) return null;

  const availableSizes = extractAvailableSizesFromShopifyJs({
    ...data,
    variants: scopedVariants,
  });
  const category = detectCategory(data.title, data.type || "");
  const color = detectColor(`${chosenColorLabel} ${data.title} ${data.type || ""}`);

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
 * - Heavily prioritizes stores matching the shopper's explicit style choices
 * - Prioritizes size-inclusive stores when extended sizes (14..20, 1X..3X) are requested
 * - Includes up to 1-2 matching favorite-brand stores + 4 unfamiliar stores
 */
function pickStoresForShopper(
  taste: TasteProfile,
  recentLikedTags: string[],
  batchOffset: number
): LiveStoreConfig[] {
  const favSet = new Set(taste.favoredBrands.map((b) => b.toUpperCase()));
  const styleTokens = new Set<string>(
    taste.boardSummary.style.map((s) => s.toLowerCase())
  );
  const otherTokens = new Set<string>([
    ...Object.keys(taste.boardTags).filter((k) => !k.startsWith("brand:") && taste.boardTags[k] > 0),
    ...taste.boardSummary.category.map((s) => s.toLowerCase()),
    ...taste.boardSummary.color.map((s) => s.toLowerCase()),
    ...recentLikedTags,
  ]);
  const lowBudget =
    typeof taste.maxBudgetCents === "number" && taste.maxBudgetCents <= 16000;
  const needExtended = isExtendedSizeRequest(taste.preferredSize);

  const scoreStore = (s: LiveStoreConfig): number => {
    let score = 0;
    for (const h of s.styleHints) {
      if (styleTokens.has(h)) score += 5; // Explicit style strongly steers store choice
      else if (otherTokens.has(h)) score += 1.5;
    }
    if (needExtended) {
      score += s.extendedSizes ? 8 : -4;
    }
    if (lowBudget && s.priceTier === "accessible") score += 2.5;
    if (lowBudget && s.priceTier === "mid") score += 1;
    if (lowBudget && s.priceTier === "mid-high") score -= 2;
    return score;
  };

  const favoriteStores = LIVE_SHOPIFY_STORES.filter((s) => favSet.has(s.brand))
    .sort((a, b) => scoreStore(b) - scoreStore(a))
    .slice(0, 2);

  // Allow searching both unfamiliar stores and extended-size catalog stores when extended size is needed
  const discoveryPool = LIVE_SHOPIFY_STORES.filter(
    (s) => (!s.inSeededCatalog || needExtended) && !favSet.has(s.brand)
  ).sort((a, b) => scoreStore(b) - scoreStore(a));

  const picked: LiveStoreConfig[] = [];
  // Always include matching favorite-brand stores first so favorite brands are actively searched
  for (const s of favoriteStores) {
    if (!picked.some((p) => p.retailer === s.retailer)) picked.push(s);
  }
  // Include at least one accessible accessory store (Gorjana / Cuyana) so accessories naturally appear
  const accessoryStore = LIVE_SHOPIFY_STORES.find(
    (s) => s.retailer === "Gorjana" || s.retailer === "Cuyana"
  );
  if (accessoryStore && !picked.some((p) => p.retailer === accessoryStore.retailer)) {
    picked.push(accessoryStore);
  }
  if (batchOffset === 0) {
    for (const s of discoveryPool.slice(0, 4)) {
      if (!picked.some((p) => p.retailer === s.retailer)) picked.push(s);
    }
  } else {
    const start = (batchOffset * 2) % Math.max(1, discoveryPool.length);
    const rotated = [
      ...discoveryPool.slice(start),
      ...discoveryPool.slice(0, start),
    ];
    for (const s of rotated.slice(0, 4)) {
      if (!picked.some((p) => p.retailer === s.retailer)) picked.push(s);
    }
  }
  return picked.slice(0, 6);
}

/**
 * Builds 2 seasonal + accessory-aware search queries from the shopper's style, season,
 * and category preferences. Keeps dresses out of default Discover searches.
 */
function buildSearchQueries(
  taste: TasteProfile,
  recentLikedTags: string[],
  batchOffset: number
): string[] {
  const activeSeason = taste.preferredSeason || getCurrentSeason();
  const seasonDefaults: Record<"winter" | "spring" | "summer" | "fall", string[]> = {
    winter: ["sweater", "jacket", "coat", "knit", "pant"],
    spring: ["cardigan", "blouse", "trench", "pant", "top"],
    summer: ["tank", "linen", "short", "blouse", "top"],
    fall: ["sweater", "blazer", "pant", "jacket", "knit"],
  };
  const accessoryQueries = ["bag", "necklace", "sunglasses", "belt", "earrings"];

  // Keep dresses out of default Discover search queries
  const nonDressCategories = taste.boardSummary.category.filter(
    (c) => c.toLowerCase() !== "dresses"
  );
  const categories =
    nonDressCategories.length > 0 ? nonDressCategories : seasonDefaults[activeSeason];
  const styles = taste.boardSummary.style;
  const colors = taste.boardSummary.color;

  const queries: string[] = [];
  const primaryCat = categories[batchOffset % categories.length].replace(/s$/, "");

  // Query 1: color + seasonal clothing query (respects explicit selected colors & season)
  if (colors.length > 0) {
    const color = colors[batchOffset % colors.length];
    queries.push(`${color} ${primaryCat}`);
  } else if (styles.length > 0) {
    const styleWord = styles[batchOffset % styles.length];
    const queryMap: Record<string, string> = {
      vintage: "floral",
      boho: "crochet",
      romantic: "lace",
      minimalist: "knit",
      tailored: "blazer",
      streetwear: "cargo",
      evening: "satin",
      workwear: "twill",
    };
    const mapped = queryMap[styleWord.toLowerCase()] || styleWord;
    queries.push(`${mapped} ${primaryCat}`);
  } else {
    queries.push(primaryCat);
  }

  // Query 2: second selected color + fall piece, or accessory query matching selected color
  if (colors.length > 1) {
    const secondColor = colors[(batchOffset + 1) % colors.length];
    const secondCat = categories[(batchOffset + 1) % categories.length].replace(/s$/, "");
    queries.push(`${secondColor} ${secondCat}`);
  } else if (colors.length === 1) {
    queries.push(`${colors[0]} ${accessoryQueries[batchOffset % accessoryQueries.length]}`);
  } else {
    queries.push(accessoryQueries[batchOffset % accessoryQueries.length]);
  }

  if (isExtendedSizeRequest(taste.preferredSize)) {
    return Array.from(new Set(["curve top", "pant", ...queries])).slice(0, 2);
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
 * Runs ONE live product discovery pass across verified US-shipping Shopify stores,
 * verifying each candidate's real image, listed USD price, direct product URL,
 * US shipping, and live per-size stock availability via `/products/<handle>.js`.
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

  const candidateHandles: Array<{ store: LiveStoreConfig; handle: string }> = [];
  const seenHandles = new Set<string>();

  await Promise.all(
    stores.map(async (store) => {
      for (const q of queries) {
        const suggestUrl = `${store.baseUrl}/search/suggest.json?q=${encodeURIComponent(
          q
        )}&resources[type]=product&resources[limit]=5`;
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
          if (candidateHandles.filter((c) => c.store.retailer === store.retailer).length >= 5) {
            break;
          }
        }
      }
    })
  );

  const verified = await Promise.all(
    candidateHandles.slice(0, 18).map(({ store, handle }) =>
      verifyShopifyProductHandle(store, handle, params.taste.boardSummary.color)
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
