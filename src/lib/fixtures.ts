import type { Product } from "./types";

export const TAG_VOCABULARY = {
  style: [
    "minimalist",
    "tailored",
    "going-out",
    "avant-garde",
    "editorial",
    "quiet-luxury",
    "evening",
    "workwear",
    "architectural",
    "street",
  ],
  color: [
    "black",
    "navy",
    "ink-blue",
    "charcoal",
    "grey",
    "slate",
    "white",
    "cream",
    "espresso",
  ],
  category: [
    "knitwear",
    "coats",
    "jackets",
    "pants",
    "dresses",
    "skirts",
    "tops",
    "bags",
    "shoes",
  ],
  silhouette: [
    "oversized",
    "boxy",
    "cropped",
    "tailored-slim",
    "wide-leg",
    "column",
    "stand-collar",
    "structured",
    "relaxed",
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

/**
 * Approved Loop 01 visual baseline fixtures (explicitly marked isDemo: true).
 * Preserves exact imagery, titles, prices, and independent-label styling from the approved prototype.
 */
export const LOOP01_FIXTURE_PRODUCTS: Product[] = [
  {
    id: "fixture-vesper-lane-knit",
    retailer: "Vesper Lane Studio",
    retailerItemKey: "vl-mohair-001",
    canonicalUrl: "/retailer/fixture-vesper-lane-knit",
    brand: "VESPER LANE",
    name: "INK-BLUE OVERSIZED KNIT",
    imageUrl: "/assets/card-01-vesper-lane.jpg",
    priceCents: 42000,
    currency: "USD",
    category: "knitwear",
    color: "ink-blue",
    tags: ["minimalist", "editorial", "ink-blue", "knitwear", "oversized"],
    active: true,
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
    priceCents: 89000,
    currency: "USD",
    category: "coats",
    color: "navy",
    tags: ["tailored", "architectural", "navy", "coats", "stand-collar"],
    active: true,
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
    priceCents: 64000,
    currency: "USD",
    category: "jackets",
    color: "charcoal",
    tags: ["minimalist", "architectural", "charcoal", "jackets", "boxy", "cropped"],
    active: true,
    priceCheckedAt: "2026-12-10",
    isDemo: true,
    lookLabel: "LOOK 003 / BERLIN",
  },
];
