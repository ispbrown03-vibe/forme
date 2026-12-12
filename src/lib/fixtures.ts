import type { Product } from "./types";

export const TAG_VOCABULARY = {
  style: [
    "minimalist",
    "tailored",
    "editorial",
    "quiet-luxury",
    "romantic",
    "boho",
    "coastal",
    "preppy",
    "sporty",
    "street",
    "going-out",
    "evening",
    "workwear",
    "vintage",
    "western",
    "y2k",
    "avant-garde",
  ],
  color: [
    "black",
    "white",
    "cream",
    "grey",
    "charcoal",
    "navy",
    "ink-blue",
    "espresso",
    "tan",
    "olive",
    "sage",
    "red",
    "burgundy",
    "pink",
    "coral",
    "yellow",
    "cobalt",
    "lavender",
    "denim",
    "metallic",
  ],
  category: [
    "tops",
    "knitwear",
    "dresses",
    "pants",
    "denim",
    "skirts",
    "jackets",
    "coats",
    "activewear",
    "jumpsuits",
    "shoes",
    "bags",
  ],
  silhouette: [
    "oversized",
    "relaxed",
    "boxy",
    "cropped",
    "tailored-slim",
    "fitted",
    "wide-leg",
    "straight-leg",
    "a-line",
    "column",
    "mini",
    "midi",
    "maxi",
    "structured",
    "draped",
  ],
} as const;

export const ALL_VALID_TAGS = new Set<string>([
  ...TAG_VOCABULARY.style,
  ...TAG_VOCABULARY.color,
  ...TAG_VOCABULARY.category,
  ...TAG_VOCABULARY.silhouette,
]);

export function normalizeTag(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-")
    .replace(/[^a-z0-9-]/g, "");
}

export function formatPrice(priceCents: number, currency = "USD"): string {
  const amount = priceCents / 100;
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      maximumFractionDigits: priceCents % 100 === 0 ? 0 : 2,
    }).format(amount);
  } catch {
    return `$${amount.toFixed(priceCents % 100 === 0 ? 0 : 2)}`;
  }
}

export function formatRetailerHost(canonicalUrl: string, fallbackRetailer: string): string {
  try {
    const parsed = new URL(canonicalUrl);
    return parsed.hostname.replace(/^www\./, "").toUpperCase();
  } catch {
    return fallbackRetailer.toUpperCase();
  }
}

export function toProxyImageUrl(imageUrl: string): string {
  if (!imageUrl) return "";
  if (imageUrl.startsWith("/")) return imageUrl;
  const normalized = imageUrl.startsWith("//") ? `https:${imageUrl}` : imageUrl;
  if (normalized.startsWith("https://") || normalized.startsWith("http://")) {
    return `/api/image?url=${encodeURIComponent(normalized)}`;
  }
  return imageUrl;
}

export const LOOP01_FIXTURE_PRODUCTS: Product[] = [
  {
    id: "fixture-vesper-lane-knit",
    retailer: "Vesper Lane Studio",
    retailerItemKey: "vl-mohair-001",
    canonicalUrl: "/retailer/fixture-vesper-lane-knit",
    brand: "VESPER LANE",
    name: "INK-BLUE OVERSIZED KNIT",
    imageUrl: "/assets/card-01-vesper-lane.jpg",
    imagePermission: "owned",
    priceCents: 42000,
    currency: "USD",
    category: "knitwear",
    color: "ink-blue",
    tags: ["minimalist", "editorial", "ink-blue", "knitwear", "oversized"],
    active: true,
    shipsToUs: true,
    shippingVerifiedAt: "2026-12-10",
    priceCheckedAt: "2026-12-10",
    isDemo: true,
    lookLabel: "LOOK 001 / ANTWERP",
  },
  {
    id: "fixture-atelier-sorel-coat",
    retailer: "Garmentory",
    retailerItemKey: "as-coat-002",
    canonicalUrl: "/retailer/fixture-atelier-sorel-coat",
    brand: "ATELIER SOREL",
    name: "MIDNIGHT STAND-COLLAR COAT",
    imageUrl: "/assets/card-02-atelier-sorel.jpg",
    imagePermission: "owned",
    priceCents: 89000,
    currency: "USD",
    category: "coats",
    color: "navy",
    tags: ["tailored", "editorial", "navy", "coats", "structured"],
    active: true,
    shipsToUs: true,
    shippingVerifiedAt: "2026-12-10",
    priceCheckedAt: "2026-12-10",
    isDemo: true,
    lookLabel: "LOOK 002 / PARIS",
  },
  {
    id: "fixture-maison-kehl-jacket",
    retailer: "Dover Street Market",
    retailerItemKey: "mk-boucle-003",
    canonicalUrl: "/retailer/fixture-maison-kehl-jacket",
    brand: "MAISON KEHL",
    name: "CROPPED BOUCLÉ BOXY JACKET",
    imageUrl: "/assets/card-03-maison-kehl.jpg",
    imagePermission: "owned",
    priceCents: 64000,
    currency: "USD",
    category: "jackets",
    color: "charcoal",
    tags: ["minimalist", "tailored", "charcoal", "jackets", "boxy", "cropped"],
    active: true,
    shipsToUs: true,
    shippingVerifiedAt: "2026-12-10",
    priceCheckedAt: "2026-12-10",
    isDemo: true,
    lookLabel: "LOOK 003 / BERLIN",
  },
];
