import { isUnsizedAccessory } from "./live-discovery";
import { isBlockedBySeasonHardFilter } from "./products/apparel-filter";
import { resolveRetailerSizeMatch } from "./size-charts";
import type { Product, StylistFilters, SwipeDecision } from "./types";

export interface RankedProduct extends Product {
  score: number;
}

const STOP_WORDS = new Set([
  "the",
  "in",
  "of",
  "and",
  "with",
  "for",
  "by",
  "a",
  "an",
  "black",
  "white",
  "cream",
  "grey",
  "gray",
  "charcoal",
  "navy",
  "blue",
  "red",
  "green",
  "sage",
  "olive",
  "pink",
  "yellow",
  "coral",
  "cobalt",
  "lavender",
  "burgundy",
  "plum",
  "emerald",
  "brown",
  "espresso",
  "tan",
  "cacao",
  "mushroom",
  "cherry",
  "berry",
  "ivory",
  "beige",
]);

export function clampAffinity(value: number): number {
  return Math.max(-5, Math.min(5, value));
}

function titleTokens(name: string): string[] {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3);
}

/**
 * Distinct non-brand product tags (explicit tags + category + color + meaningful title tokens)
 * so custom user entries (e.g. "emerald", "plum", "plaid", "floral", "linen") match cleanly.
 */
export function distinctProductTags(product: Product): string[] {
  const set = new Set<string>();
  for (const raw of product.tags) {
    const t = raw.trim().toLowerCase();
    if (t) set.add(t);
  }
  if (product.category) set.add(product.category.trim().toLowerCase());
  if (product.color) set.add(product.color.trim().toLowerCase());
  for (const tok of titleTokens(product.name)) {
    if (!STOP_WORDS.has(tok)) set.add(tok);
  }
  return Array.from(set);
}

const COLOR_STYLE_WORDS = new Set([
  "black", "white", "ivory", "cream", "ecru", "beige", "sand", "tan", "camel", "toffee",
  "brown", "espresso", "chocolate", "mocha", "navy", "blue", "cobalt", "indigo", "azure",
  "red", "cherry", "crimson", "burgundy", "bordeaux", "wine", "maroon", "green", "sage",
  "olive", "forest", "emerald", "plum", "pink", "blush", "rose", "berry", "coral",
  "yellow", "mustard", "butter", "grey", "gray", "charcoal", "graphite", "soot", "slate",
  "lavender", "lilac", "multi", "floral", "stripe", "striped", "plaid", "check", "gingham",
  "heathered", "dark", "light", "rich", "bright", "deep", "soft", "wash", "washed",
]);

/**
 * Normalizes a product's brand + style title (stripping colorways after |, -, --, or "in <color>")
 * so multiple color variants of the same garment collapse to one card per deck.
 */
export function canonicalStyleKey(p: Product): string {
  const brand = p.brand.trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  // Strip trailing colorway after "|", " -- ", " - ", or " in <color>"
  let base = p.name
    .split("|")[0]
    .split(/\s+--\s+/)[0]
    .split(/\s+-\s+/)[0]
    .replace(/\s+in\s+[a-z0-9\s/]+$/i, "")
    .toLowerCase();

  const words = base
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 1 && w !== "the" && !COLOR_STYLE_WORDS.has(w));

  const styleSlug = words.join(" ") || base.replace(/[^a-z0-9]+/g, " ").trim();
  return `${brand}::${styleSlug}`;
}

export function isNearDuplicate(a: Product, b: Product): boolean {
  if (a.brand.toLowerCase() !== b.brand.toLowerCase()) return false;
  if (canonicalStyleKey(a) === canonicalStyleKey(b)) return true;
  if (
    a.category.toLowerCase() === b.category.toLowerCase() &&
    a.color.toLowerCase() === b.color.toLowerCase() &&
    Math.abs(a.priceCents - b.priceCents) <= 500
  ) {
    return true;
  }
  const coreA = new Set(titleTokens(a.name).filter((w) => !STOP_WORDS.has(w)));
  const coreB = new Set(titleTokens(b.name).filter((w) => !STOP_WORDS.has(w)));
  if (coreA.size === 0 || coreB.size === 0) return false;
  let overlap = 0;
  for (const w of coreA) {
    if (coreB.has(w)) overlap += 1;
  }
  const ratio = overlap / Math.min(coreA.size, coreB.size);
  return ratio >= 0.6;
}

export interface PassPenaltyMaps {
  color: Record<string, number>;
  category: Record<string, number>;
  style: Record<string, number>;
  fit: Record<string, number>;
  priceBracket: Record<string, number>;
  seasonOccasion: Record<string, number>;
}

export function priceBracketKey(priceCents: number): string {
  if (priceCents <= 5000) return "0-50";
  if (priceCents <= 10000) return "50-100";
  if (priceCents <= 15000) return "100-150";
  if (priceCents <= 25000) return "150-250";
  return "250+";
}

export interface LikeBoostMaps {
  color: Record<string, number>;
  category: Record<string, number>;
  style: Record<string, number>;
}

/**
 * Vibe Decay: linearly decays initial image/board tag weight from 1.0 (0 swipes)
 * down to 0.0 at 30+ swipes so real swipe data completely overrides initial image tags.
 */
export function computeVibeDecay(swipeCount: number): number {
  return Math.max(0, Number((1 - swipeCount / 30).toFixed(4)));
}

/**
 * Aggressive Positive Reinforcement:
 * When a user LIKES an item, boost its core attributes (category, color, style/silhouette)
 * by +100 so similar attributes rise aggressively in subsequent batches.
 */
export function buildLikeBoosts(
  swipes: SwipeDecision[],
  productsById: Map<string, Product>
): LikeBoostMaps {
  const boosts: LikeBoostMaps = {
    color: {},
    category: {},
    style: {},
  };

  for (const swipe of swipes) {
    if (swipe.decision !== "like") continue;
    const product = productsById.get(swipe.productId);
    if (!product) continue;

    const color = product.color.trim().toLowerCase();
    const specCat = specificCategoryKey(product);
    const tags = distinctProductTags(product);

    if (color && color !== "neutral") {
      boosts.color[color] = (boosts.color[color] ?? 0) + 100;
    }
    if (specCat) {
      boosts.category[specCat] = (boosts.category[specCat] ?? 0) + 100;
    }
    for (const t of tags) {
      if (STYLE_ATTRIBUTE_TOKENS.has(t)) {
        boosts.style[t] = (boosts.style[t] ?? 0) + 100;
      }
    }
  }

  return boosts;
}

const COLD_START_AESTHETICS = [
  "minimalist",
  "tailored",
  "casual",
  "romantic",
  "streetwear",
  "classic",
  "preppy",
  "boho",
  "edgy",
];

function primaryAestheticOf(p: Product): string {
  const tags = new Set(distinctProductTags(p));
  for (const aes of COLD_START_AESTHETICS) {
    if (tags.has(aes)) return aes;
  }
  return p.category.trim().toLowerCase() || "other";
}

/**
 * Cold Start Diversity: when a user has no Pinterest/photo upload (no vibe tags),
 * mix distinct aesthetics across the deck so they aren't shown a single monotonous style.
 */
export function diversifyColdStartAesthetics<T extends Product>(items: T[]): T[] {
  const pool = [...items];
  const out: T[] = [];
  const usedAesthetics = new Map<string, number>();

  while (pool.length > 0) {
    const prevAes = out.length > 0 ? primaryAestheticOf(out[out.length - 1]) : null;
    // Prefer an aesthetic not yet used (or least used) and different from the previous card
    let bestIdx = 0;
    let bestCount = Infinity;
    for (let i = 0; i < pool.length; i += 1) {
      const aes = primaryAestheticOf(pool[i]);
      const cnt = usedAesthetics.get(aes) ?? 0;
      const effectiveCnt = aes === prevAes ? cnt + 10 : cnt;
      if (effectiveCnt < bestCount) {
        bestCount = effectiveCnt;
        bestIdx = i;
        if (effectiveCnt === 0) break;
      }
    }
    const picked = pool.splice(bestIdx, 1)[0];
    const aes = primaryAestheticOf(picked);
    usedAesthetics.set(aes, (usedAesthetics.get(aes) ?? 0) + 1);
    out.push(picked);
  }

  return out;
}

const FIT_SILHOUETTE_TOKENS = new Set([
  "oversized",
  "relaxed",
  "boxy",
  "slouchy",
  "loose",
  "fitted",
  "slim",
  "tailored-slim",
  "straight-leg",
  "wide-leg",
  "cropped",
  "mini",
  "midi",
  "maxi",
  "structured",
  "draped",
  "bodycon",
  "a-line",
  "high-waisted",
  "low-rise",
  "double-breasted",
]);

const STYLE_ATTRIBUTE_TOKENS = new Set([
  "minimalist",
  "tailored",
  "classic",
  "vintage",
  "romantic",
  "boho",
  "streetwear",
  "casual",
  "evening",
  "workwear",
  "preppy",
  "edgy",
  "colorful",
  "editorial",
  "quiet-luxury",
  "athletic",
  "athleisure",
  "floral",
  "ruffle",
  "lace",
  "plaid",
  "striped",
  "satin",
  "silk",
  "leather",
  ...FIT_SILHOUETTE_TOKENS,
]);

export function specificCategoryKey(p: { name?: string; category?: string }): string {
  const name = (p.name || "").toLowerCase();
  const cat = (p.category || "").trim().toLowerCase();
  if (/\bblazer\b/.test(name)) return "blazers";
  if (/\b(sweater|cardigan|pullover|knit)\b/.test(name)) return "knitwear";
  if (/\b(coat|trench|parka|overcoat)\b/.test(name)) return "coats";
  if (/\b(dress|gown|sundress)\b/.test(name)) return "dresses";
  if (/\b(short|shorts|skort)\b/.test(name)) return "shorts";
  return cat || "tops";
}

/**
 * Nuanced multi-select attribute pass penalties (Agentic Stylist — NO brand muting):
 * - wrong_color    -> color -50
 * - wrong_category -> specific category -100
 * - wrong_style    -> style/silhouette tags -40
 * - wrong_fit      -> fit/cut tags -35
 * - not_for_me     -> color -20 and category -20
 */
export function buildPassPenalties(
  swipes: SwipeDecision[],
  productsById: Map<string, Product>
): PassPenaltyMaps {
  const penalties: PassPenaltyMaps = {
    color: {},
    category: {},
    style: {},
    fit: {},
    priceBracket: {},
    seasonOccasion: {},
  };

  for (const swipe of swipes) {
    if (swipe.decision !== "pass") continue;
    const product = productsById.get(swipe.productId);
    if (!product) continue;

    const reasons =
      Array.isArray(swipe.passReasons) && swipe.passReasons.length > 0
        ? swipe.passReasons
        : typeof swipe.passReason === "string" && swipe.passReason.trim()
          ? swipe.passReason.split(",").map((s) => s.trim()).filter(Boolean)
          : ["not_for_me"];

    const color = product.color.trim().toLowerCase();
    const specCat = specificCategoryKey(product);
    const baseCat = product.category.trim().toLowerCase();
    const tags = distinctProductTags(product);
    const bracket = priceBracketKey(product.priceCents);

    for (const reason of reasons) {
      if (reason === "wrong_color") {
        if (color && color !== "neutral") {
          penalties.color[color] = (penalties.color[color] ?? 0) - 50;
        }
      } else if (reason === "wrong_category") {
        if (specCat) {
          penalties.category[specCat] = (penalties.category[specCat] ?? 0) - 100;
        }
        if (baseCat && baseCat !== specCat) {
          penalties.category[baseCat] = (penalties.category[baseCat] ?? 0) - 80;
        }
      } else if (reason === "wrong_style") {
        for (const t of tags) {
          if (STYLE_ATTRIBUTE_TOKENS.has(t)) {
            penalties.style[t] = (penalties.style[t] ?? 0) - 40;
          }
        }
      } else if (reason === "wrong_fit") {
        for (const t of tags) {
          if (FIT_SILHOUETTE_TOKENS.has(t)) {
            penalties.fit[t] = (penalties.fit[t] ?? 0) - 35;
          }
        }
      } else if (reason === "too_expensive") {
        // -50 penalty to this price bracket (and higher brackets)
        penalties.priceBracket[bracket] = (penalties.priceBracket[bracket] ?? 0) - 50;
      } else if (reason === "wrong_season") {
        // -60 penalty to category + seasonal/occasion tags of this piece
        if (specCat) {
          penalties.seasonOccasion[specCat] = (penalties.seasonOccasion[specCat] ?? 0) - 60;
        }
        for (const t of tags) {
          if (
            ["linen", "summer", "beach", "resort", "evening", "going-out", "cocktail", "athletic", "athleisure", "workwear", "casual", "wool", "fleece", "puffer"].includes(
              t
            )
          ) {
            penalties.seasonOccasion[t] = (penalties.seasonOccasion[t] ?? 0) - 60;
          }
        }
      } else {
        // "not_for_me": penalize specific color & category by -20, leave brand untouched
        if (color && color !== "neutral") {
          penalties.color[color] = (penalties.color[color] ?? 0) - 20;
        }
        if (specCat) {
          penalties.category[specCat] = (penalties.category[specCat] ?? 0) - 20;
        }
      }
    }
  }

  return penalties;
}

/**
 * Strict Brand Rotation & Anti-Clumping (Max 2 per Brand, Round-Robin):
 * Groups candidates by brand and rotates through brands round-robin
 * (e.g. Aritzia -> Alo -> Lululemon -> Aritzia -> Alo -> Lululemon)
 * while enforcing a strict maximum of 2 items from any single brand
 * and maximum 2 items per specific category in any batch of `batchSize` (10).
 */
export function enforceBatchDiversity<T extends { brand: string; category: string; name?: string }>(
  items: T[],
  batchSize = 10
): T[] {
  // Group items by brand preserving their ranked order within each brand
  const brandQueues = new Map<string, T[]>();
  const brandOrder: string[] = [];
  for (const item of items) {
    const b = item.brand.trim().toLowerCase();
    if (!brandQueues.has(b)) {
      brandQueues.set(b, []);
      brandOrder.push(b);
    }
    brandQueues.get(b)!.push(item);
  }

  const out: T[] = [];
  const brandCounts = new Map<string, number>();
  const catCounts = new Map<string, number>();

  // Round-robin across brands: round 1 takes 1st item from each brand, round 2 takes 2nd item (strict max 2 per brand)
  for (let round = 0; round < 2 && out.length < batchSize; round += 1) {
    for (const b of brandOrder) {
      if (out.length >= batchSize) break;
      if ((brandCounts.get(b) ?? 0) >= 2) continue;
      const queue = brandQueues.get(b)!;
      if (queue.length === 0) continue;

      const prevCat = out.length > 0 ? specificCategoryKey(out[out.length - 1]) : null;
      // Prefer an item in this brand's queue that respects category cap (<2) and differs from prevCat
      let idx = queue.findIndex((c) => {
        const cat = specificCategoryKey(c);
        return (catCounts.get(cat) ?? 0) < 2 && cat !== prevCat;
      });
      if (idx === -1) {
        idx = queue.findIndex((c) => (catCounts.get(specificCategoryKey(c)) ?? 0) < 2);
      }
      if (idx === -1) {
        // Only relax category cap on round 2 if needed to avoid starving brand diversity
        idx = 0;
      }

      const picked = queue.splice(idx, 1)[0];
      const cat = specificCategoryKey(picked);
      brandCounts.set(b, (brandCounts.get(b) ?? 0) + 1);
      catCounts.set(cat, (catCounts.get(cat) ?? 0) + 1);
      out.push(picked);
    }
  }

  return out;
}

export function interleaveBrands<T extends { brand: string }>(items: T[]): T[] {
  const pool = [...items];
  const out: T[] = [];

  while (pool.length > 0) {
    const n = out.length;
    const prev1 = n >= 1 ? out[n - 1].brand.trim().toLowerCase() : null;
    const prev2 = n >= 2 ? out[n - 2].brand.trim().toLowerCase() : null;

    let chosenIdx = 0;
    if (prev1 && prev2 && prev1 === prev2) {
      const altIdx = pool.findIndex(
        (c) => c.brand.trim().toLowerCase() !== prev1
      );
      if (altIdx !== -1) {
        chosenIdx = altIdx;
      }
    }

    out.push(pool.splice(chosenIdx, 1)[0]);
  }

  return out;
}

/**
 * Deterministic tag affinity table with Vibe Decay:
 * - Initialize each tag from boardTags/preferences at 0..+2 scaled by vibeDecay (1.0 -> 0.0 at 30 swipes)
 * - Add +2 for each liked item containing that tag
 * - Do NOT penalize brand on pass
 * - Clamp combined affinity to [-5, +5]
 */
export function buildTagAffinities(
  boardTags: Record<string, number>,
  swipes: SwipeDecision[],
  productsById: Map<string, Product>
): Record<string, number> {
  const raw: Record<string, number> = {};
  const vibeDecay = computeVibeDecay(swipes.length);

  for (const [tag, weight] of Object.entries(boardTags || {})) {
    const key = tag.trim().toLowerCase();
    if (!key) continue;
    const boundedBoard = Math.max(0, Math.min(2, Number(weight) || 0));
    // Brand preferences remain active; visual vibe/image tags decay to 0 after 30 swipes
    const scaled = key.startsWith("brand:") ? boundedBoard : boundedBoard * vibeDecay;
    if (scaled > 0) {
      raw[key] = scaled;
    }
  }

  for (const swipe of swipes) {
    const product = productsById.get(swipe.productId);
    if (!product) continue;
    const isLike = swipe.decision === "like";
    if (isLike) {
      for (const tag of distinctProductTags(product)) {
        raw[tag] = (raw[tag] ?? 0) + 2;
      }
      const color = product.color.trim().toLowerCase();
      const category = product.category.trim().toLowerCase();
      if (color && category) {
        const comboKey = `combo:${color}::${category}`;
        raw[comboKey] = (raw[comboKey] ?? 0) + 2.5;
      }
      if (category) {
        const catKey = `cat:${category}`;
        raw[catKey] = (raw[catKey] ?? 0) + 2.0;
      }
      if (/\bblazer\b/i.test(product.name)) {
        raw["blazer"] = (raw["blazer"] ?? 0) + 2.5;
      }
      const brandKey = `brand:${product.brand.trim().toLowerCase()}`;
      raw[brandKey] = (raw[brandKey] ?? 0) + 0.75;
    } else {
      // Pass: gentle tag signal only; NEVER mute/penalize brand here
      for (const tag of distinctProductTags(product)) {
        raw[tag] = (raw[tag] ?? 0) - 0.5;
      }
    }
  }

  const clamped: Record<string, number> = {};
  for (const [tag, score] of Object.entries(raw)) {
    clamped[tag] = clampAffinity(score);
  }
  return clamped;
}

const COLOR_FAMILIES: Record<string, string[]> = {
  black: ["black", "onyx", "noir", "jet"],
  espresso: ["espresso", "chocolate", "mocha", "cocoa", "dark brown", "brown"],
  brown: ["brown", "espresso", "chocolate", "mocha", "cocoa", "chestnut"],
  navy: ["navy", "midnight", "indigo", "ink-blue"],
  "ink-blue": ["ink-blue", "navy", "indigo", "cobalt"],
  white: ["white", "ivory", "ecru", "chalk"],
  cream: ["cream", "ivory", "ecru", "bone", "oatmeal"],
  grey: ["grey", "gray", "heather", "slate", "graphite", "soot"],
  charcoal: ["charcoal", "graphite", "soot", "dark grey", "slate"],
  tan: ["tan", "camel", "khaki", "toffee", "sand", "beige"],
  olive: ["olive", "moss", "khaki", "fatigue", "army"],
  sage: ["sage", "eucalyptus", "mint"],
  burgundy: ["burgundy", "bordeaux", "wine", "maroon", "oxblood", "plum"],
  red: ["red", "cherry", "crimson", "scarlet", "carmine", "tomato"],
  emerald: ["emerald", "forest", "pine", "kelly"],
  plum: ["plum", "aubergine", "eggplant", "burgundy"],
  pink: ["pink", "blush", "rose", "berry", "magenta"],
  yellow: ["yellow", "mustard", "butter", "gold"],
  cobalt: ["cobalt", "royal", "azure", "bright blue"],
  lavender: ["lavender", "lilac", "periwinkle"],
};

function matchesColorWord(product: Product, requestedColor: string): boolean {
  const c = requestedColor.trim().toLowerCase();
  if (!c) return true;
  const family = COLOR_FAMILIES[c] || [c];
  const prodColor = product.color.trim().toLowerCase();
  if (family.includes(prodColor)) return true;
  // Only fall back to product name if product.color was 'neutral' / unspecified,
  // never let store-level tags override the actual verified variant color.
  if (prodColor === "neutral" || !prodColor) {
    const paddedName = ` ${product.name.toLowerCase().replace(/[^a-z0-9]+/g, " ")} `;
    return family.some((f) => paddedName.includes(` ${f.replace(/-/g, " ")} `));
  }
  return false;
}

/**
 * Excludes standalone summer tanks/shorts/strapless/camisoles in Fall & Winter,
 * while allowing sleeveless pieces clearly suited to fall layering (sweater vest, knit vest, vest).
 */
function isExcludedForSeason(
  product: Product,
  season: "winter" | "spring" | "summer" | "fall" | undefined
): boolean {
  if (season !== "fall" && season !== "winter") return false;
  const text = ` ${product.name} ${product.tags.join(" ")} `.toLowerCase();
  const isSummerItem = /\b(tank|camisole|cami|strapless|halter|tube top|shorts|skort|bikini|swimsuit|sundress)\b/.test(
    text
  );
  if (!isSummerItem) return false;
  const isFallLayering = /\b(sweater vest|knit vest|wool vest|cashmere vest|quilted vest|puffer vest|vest)\b/.test(
    text
  );
  return !isFallLayering;
}

export function matchesFilters(product: Product, filters?: StylistFilters | null): boolean {
  if (!filters) return true;

  if (
    typeof filters.maxPriceCents === "number" &&
    product.priceCents > filters.maxPriceCents
  ) {
    return false;
  }
  if (
    typeof filters.minPriceCents === "number" &&
    product.priceCents < filters.minPriceCents
  ) {
    return false;
  }
  if (
    filters.currency &&
    product.currency.toUpperCase() !== filters.currency.toUpperCase()
  ) {
    return false;
  }
  if (
    filters.requiredSize &&
    !isUnsizedAccessory(product) &&
    !resolveRetailerSizeMatch(product, filters.requiredSize).matched
  ) {
    return false;
  }
  if (
    filters.category &&
    product.category.toLowerCase() !== filters.category.toLowerCase()
  ) {
    return false;
  }

  // Prevent denim shorts, overalls, jackets, skirts, or dresses from appearing in a jeans search
  if (
    filters.category?.toLowerCase() === "denim" &&
    /\bjeans?\b/i.test(filters.rawQuery || "")
  ) {
    if (/\b(short|shorts|skort|overall|overalls|jacket|blazer|skirt|dress)\b/i.test(product.name)) {
      return false;
    }
  }

  // Multi-color OR list (e.g. "emerald or plum" -> matches emerald OR plum)
  const colorList =
    filters.colors && filters.colors.length > 0
      ? filters.colors
      : filters.color
        ? [filters.color]
        : [];
  if (colorList.length > 0) {
    const anyColorMatch = colorList.some((c) => matchesColorWord(product, c));
    if (!anyColorMatch) return false;
  }

  const TAG_SYNONYMS: Record<string, string[]> = {
    fitted: ["fitted", "slim", "sculpt", "sculpting", "bodysuit", "corset", "ribbed", "bustier", "tailored"],
    oversized: ["oversized", "relaxed", "boxy", "slouchy", "loose"],
    cropped: ["cropped", "crop", "baby"],
  };

  if (filters.tags && filters.tags.length > 0) {
    const productTags = new Set(distinctProductTags(product));
    const paddedHaystack = ` ${`${product.name} ${product.brand} ${product.category} ${product.color}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")} `;
    for (const requiredTag of filters.tags) {
      const normalized = requiredTag.toLowerCase();
      const variants = TAG_SYNONYMS[normalized] || [normalized];
      const hit = variants.some(
        (v) =>
          productTags.has(v) ||
          paddedHaystack.includes(` ${v.replace(/-/g, " ")} `)
      );
      if (!hit) {
        return false;
      }
    }
  }

  return true;
}

const STYLE_SYNONYMS: Record<string, string[]> = {
  classic: ["classic", "timeless", "tailored", "clean", "everyday", "preppy", "minimalist"],
  minimalist: ["minimalist", "clean", "sleek", "modern", "tailored", "structured", "editorial", "architectural"],
  tailored: ["tailored", "structured", "blazer", "minimalist", "menswear", "workwear", "suit"],
  vintage: ["vintage", "retro", "floral", "boho", "romantic", "plaid", "check", "print"],
  romantic: ["romantic", "floral", "lace", "ruffle", "draped", "feminine", "boho", "vintage"],
  boho: ["boho", "floral", "vintage", "romantic", "linen", "crochet", "tiered", "relaxed"],
  streetwear: ["streetwear", "boxy", "oversized", "cargo", "hoodie", "nylon", "athletic", "athleisure", "workwear"],
  casual: ["casual", "everyday", "relaxed", "lounge", "organic", "cotton", "denim"],
  evening: ["evening", "going-out", "satin", "silk", "sleek", "draped", "gown", "cocktail"],
  workwear: ["workwear", "twill", "utility", "canvas", "denim", "cord", "chore", "tailored"],
  preppy: ["preppy", "polo", "rugby", "striped", "cable", "plaid", "cashmere"],
  edgy: ["edgy", "moto", "leather", "streetwear", "hardware", "sleek"],
  colorful: ["colorful", "floral", "print", "bold", "bright", "boho", "vintage"],
};

function expandStyleTokens(styles: string[]): { exact: Set<string>; expanded: Set<string> } {
  const exact = new Set<string>();
  const expanded = new Set<string>();
  for (const raw of styles) {
    const s = raw.trim().toLowerCase();
    if (!s) continue;
    exact.add(s);
    expanded.add(s);
    for (const syn of STYLE_SYNONYMS[s] || []) {
      expanded.add(syn);
    }
  }
  return { exact, expanded };
}

/**
 * Deterministic ranking engine with verified US shipping, strict style relevance,
 * modest brand boost, near-duplicate suppression, and multi-retailer mixing.
 */
const SEASON_SIGNALS: Record<
  "winter" | "spring" | "summer" | "fall",
  { boost: string[]; penalize: string[] }
> = {
  winter: {
    boost: ["coats", "jackets", "knitwear", "cashmere", "wool", "sweater", "cardigan", "turtleneck", "mohair", "fleece", "boots", "scarf", "beanie", "velvet", "cord"],
    penalize: ["shorts", "skort", "strapless", "sleeveless", "sandal", "linen"],
  },
  spring: {
    boost: ["trench", "cardigan", "linen", "blouse", "poplin", "cotton", "loafer", "tops", "jackets", "bags", "sunglasses"],
    penalize: ["puffer", "fleece", "mohair", "parka"],
  },
  summer: {
    boost: ["linen", "tank", "shorts", "skort", "sleeveless", "strapless", "sandal", "sunglasses", "poplin", "cotton", "bags"],
    penalize: ["coats", "cashmere", "wool", "mohair", "fleece", "turtleneck", "puffer", "parka"],
  },
  fall: {
    boost: ["blazer", "trench", "jackets", "knitwear", "sweater", "cardigan", "cord", "twill", "boots", "burgundy", "olive", "espresso", "pants"],
    penalize: ["strapless", "shorts", "sandal"],
  },
};

export function extractBlockedCategories(
  swipes: SwipeDecision[],
  productsById: Map<string, Product>,
  extraBlocked?: string[]
): Set<string> {
  const blocked = new Set<string>(
    (extraBlocked || []).map((c) => c.trim().toLowerCase()).filter(Boolean)
  );
  for (const s of swipes) {
    if (s.decision !== "pass") continue;
    const reasons =
      Array.isArray(s.passReasons) && s.passReasons.length > 0
        ? s.passReasons
        : typeof s.passReason === "string" && s.passReason.trim()
          ? s.passReason.split(",").map((r) => r.trim())
          : [];
    if (!reasons.includes("wrong_category")) continue;
    const prod = productsById.get(s.productId);
    if (!prod) continue;
    const specCat = specificCategoryKey(prod);
    const baseCat = prod.category.trim().toLowerCase();
    if (specCat) blocked.add(specCat);
    if (baseCat) blocked.add(baseCat);
  }
  return blocked;
}

export function rankUnseenProducts(params: {
  products: Product[];
  swipes: SwipeDecision[];
  boardTags: Record<string, number>;
  filters?: StylistFilters | null;
  includeSwipedForSearch?: boolean;
  includeDresses?: boolean;
  minBudgetCents?: number | null;
  maxBudgetCents?: number | null;
  requiredSize?: string;
  requiredSizes?: string[];
  shoeSize?: string;
  preferredStyles?: string[];
  preferredColors?: string[];
  preferFastDelivery?: boolean;
  activeSeason?: "winter" | "spring" | "summer" | "fall";
  blockedCategories?: string[];
  excludeIds?: Set<string>;
  limit?: number;
}): RankedProduct[] {
  const {
    products,
    swipes,
    boardTags,
    filters,
    includeSwipedForSearch = false,
    includeDresses = Boolean(filters),
    minBudgetCents,
    maxBudgetCents,
    requiredSize,
    requiredSizes,
    shoeSize,
    preferredStyles = [],
    preferredColors = [],
    preferFastDelivery = false,
    activeSeason,
    blockedCategories = [],
    excludeIds,
    limit,
  } = params;

  const effectiveClothingSizes = Array.from(
    new Set(
      [
        ...(Array.isArray(requiredSizes) ? requiredSizes : []),
        ...(requiredSize ? [requiredSize] : []),
      ]
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean)
    )
  );
  const normalizedShoeSize = (shoeSize || "").trim().toUpperCase();

  const productsById = new Map<string, Product>();
  const orderIndex = new Map<string, number>();
  products.forEach((p, idx) => {
    productsById.set(p.id, p);
    orderIndex.set(p.id, idx);
  });

  const seenIds = new Set(swipes.map((s) => s.productId));
  const blockedCatSet = filters
    ? new Set<string>()
    : extractBlockedCategories(swipes, productsById, blockedCategories);
  const vibeDecay = computeVibeDecay(swipes.length);
  const affinities = buildTagAffinities(boardTags, swipes, productsById);
  const passPenalties = buildPassPenalties(swipes, productsById);
  const likeBoosts = buildLikeBoosts(swipes, productsById);
  const { exact: exactStyles, expanded: expandedStyles } = expandStyleTokens(
    vibeDecay > 0 ? preferredStyles : []
  );

  // Track any tags the user has explicitly liked via swipes so swipe overrides still work
  const likedSwipeTags = new Set<string>();
  for (const s of swipes) {
    if (s.decision !== "like") continue;
    const p = productsById.get(s.productId);
    if (!p) continue;
    for (const t of p.tags) likedSwipeTags.add(t.trim().toLowerCase());
  }

  const eligible = products.filter((p) => {
    if (!p.active || !p.shipsToUs) return false;
    if (!includeSwipedForSearch && seenIds.has(p.id)) return false;
    if (excludeIds?.has(p.id)) return false;
    // Strict budget enforcement BEFORE ranking
    if (typeof maxBudgetCents === "number" && maxBudgetCents > 0 && p.priceCents > maxBudgetCents) {
      return false;
    }
    if (typeof minBudgetCents === "number" && minBudgetCents > 0 && p.priceCents < minBudgetCents) {
      return false;
    }
    // Keep dresses out only when explicitly disabled
    if (!includeDresses && p.category.toLowerCase() === "dresses") {
      return false;
    }
    // Strict Winter Hard Filter: remove dresses, shorts, sandals unless wool/knit/cashmere/heavy/winter
    if (!filters && isBlockedBySeasonHardFilter(p, activeSeason)) {
      return false;
    }
    // Hard "Wrong Category" Block: permanently exclude blocked categories for the session
    if (!filters && blockedCatSet.size > 0) {
      const specCat = specificCategoryKey(p);
      const baseCat = p.category.trim().toLowerCase();
      if (blockedCatSet.has(specCat) || blockedCatSet.has(baseCat)) {
        return false;
      }
    }
    // Exclude standalone summer tanks/shorts in Fall & Winter on default Discover
    if (!filters && isExcludedForSeason(p, activeSeason)) {
      return false;
    }
    // Strict color enforcement on default Discover when the shopper selected colors
    if (!filters && preferredColors.length > 0) {
      const anyColorMatch = preferredColors.some((c) => matchesColorWord(p, c));
      if (!anyColorMatch) return false;
    }
    // Apply shoe size check for shoes when availableSizes is reported
    const isShoe = p.category.toLowerCase() === "shoes";
    if (isShoe) {
      if (
        normalizedShoeSize &&
        Array.isArray(p.availableSizes) &&
        p.availableSizes.length > 0 &&
        !p.availableSizes.some((s) => s.trim().toUpperCase() === normalizedShoeSize)
      ) {
        return false;
      }
    } else if (effectiveClothingSizes.length > 0 && !isUnsizedAccessory(p)) {
      // Channel3 aggregator items without variant-level size lists pass through (verified InStock)
      const isAggregatorWithoutSizes =
        p.imagePermission === "aggregator" &&
        (!Array.isArray(p.availableSizes) || p.availableSizes.length === 0);
      if (!isAggregatorWithoutSizes) {
        const anySizeMatch = effectiveClothingSizes.some(
          (sz) => resolveRetailerSizeMatch(p, sz).matched
        );
        if (!anySizeMatch) return false;
      }
    }
    if (!matchesFilters(p, filters)) return false;

    // When explicit styles are chosen (outside manual Stylist search), require genuine style fit
    // so off-style items never pad a short deck to 10 cards.
    if (!filters && expandedStyles.size > 0) {
      const pTags = distinctProductTags(p);
      const fitsStyle = pTags.some((t) => expandedStyles.has(t));
      const fitsLikedSwipe =
        likedSwipeTags.size > 0 && p.tags.some((t) => likedSwipeTags.has(t.trim().toLowerCase()));
      if (!fitsStyle && !fitsLikedSwipe) return false;
    }

    return true;
  });

  const seasonRules = activeSeason ? SEASON_SIGNALS[activeSeason] : null;

  const scored: RankedProduct[] = eligible.map((product) => {
    const tags = distinctProductTags(product);
    const coreTags = Array.from(
      new Set([
        ...product.tags.map((t) => t.trim().toLowerCase()),
        product.category.trim().toLowerCase(),
        product.color.trim().toLowerCase(),
      ].filter(Boolean))
    );

    // Give explicit preference/board/swipe matches strong signal; count extra title custom hits too
    const matchedCoreSum = coreTags.reduce((acc, t) => acc + (affinities[t] ?? 0), 0);
    const baseMean = coreTags.length > 0 ? matchedCoreSum / coreTags.length : 0;

    // Explicit style bonus scaled by Vibe Decay (decays to 0 after 30 swipes)
    let styleBonus = 0;
    if (exactStyles.size > 0 && vibeDecay > 0) {
      let exactHits = 0;
      let synHits = 0;
      for (const t of tags) {
        if (exactStyles.has(t)) exactHits += 1;
        else if (expandedStyles.has(t)) synHits += 1;
      }
      styleBonus = Math.min(1.5, exactHits * 0.75 + synHits * 0.25) * vibeDecay;
    }

    // Seasonal ranking signal + heavy Winter penalty for non-winter dresses, shorts, and sandals
    let seasonBonus = 0;
    if (seasonRules) {
      const tagSet = new Set(tags);
      const hasBoost = seasonRules.boost.some((kw) => tagSet.has(kw));
      const hasPenalize = seasonRules.penalize.some((kw) => tagSet.has(kw));
      if (hasBoost) seasonBonus += 0.35;
      else if (hasPenalize) seasonBonus -= 0.15;
    }
    if (activeSeason === "winter") {
      const text = ` ${product.name} ${product.category} ${product.tags.join(" ")} `.toLowerCase();
      const isWarmWeatherPiece =
        product.category.toLowerCase() === "dresses" ||
        /\b(dress|dresses|sundress|short|shorts|skort|sandal|sandals)\b/.test(text);
      const isWinterMaterial = /\b(wool|knit|heavy|cashmere|sweater|velvet|winter|layering|fleece|mohair)\b/.test(
        text
      );
      if (isWarmWeatherPiece && !isWinterMaterial) {
        seasonBonus -= 60;
      }
    }

    // Bonus for custom title-token matches not already in coreTags
    let customTitleBonus = 0;
    const coreSet = new Set(coreTags);
    for (const t of tags) {
      if (!coreSet.has(t) && (affinities[t] ?? 0) > 0) {
        customTitleBonus += 0.25 * affinities[t];
      }
    }

    // NO brand boost (prevents brand clumping; variety is enforced via round-robin rotation)
    const modestBrandBoost = 0;

    // Nuanced attribute-level pass penalties + aggressive +100 positive reinforcement on LIKES
    const prodColor = product.color.trim().toLowerCase();
    const prodCategory = product.category.trim().toLowerCase();
    const specCat = specificCategoryKey(product);
    const colorPenalty = prodColor ? (passPenalties.color[prodColor] ?? 0) : 0;
    const categoryPenalty =
      (specCat ? (passPenalties.category[specCat] ?? 0) : 0) +
      (prodCategory && prodCategory !== specCat ? (passPenalties.category[prodCategory] ?? 0) : 0);
    const stylePenalty = tags.reduce((acc, t) => acc + (passPenalties.style[t] ?? 0), 0);
    const fitPenalty = tags.reduce((acc, t) => acc + (passPenalties.fit[t] ?? 0), 0);
    const pricePenalty = passPenalties.priceBracket[priceBracketKey(product.priceCents)] ?? 0;
    const seasonOccasionPenalty =
      (specCat ? (passPenalties.seasonOccasion[specCat] ?? 0) : 0) +
      tags.reduce((acc, t) => acc + (passPenalties.seasonOccasion[t] ?? 0), 0);
    const nuancedPenalty =
      colorPenalty + categoryPenalty + stylePenalty + fitPenalty + pricePenalty + seasonOccasionPenalty;

    const colorLikeBoost = prodColor ? (likeBoosts.color[prodColor] ?? 0) : 0;
    const catLikeBoost = specCat ? (likeBoosts.category[specCat] ?? 0) : 0;
    const styleLikeBoost = tags.reduce((acc, t) => acc + (likeBoosts.style[t] ?? 0), 0);
    const aggressiveLikeBoost = colorLikeBoost + catLikeBoost + styleLikeBoost;

    const comboAff = prodColor && prodCategory ? (affinities[`combo:${prodColor}::${prodCategory}`] ?? 0) : 0;
    const catAff = prodCategory ? (affinities[`cat:${prodCategory}`] ?? 0) : 0;
    const blazerAff = /\bblazer\b/i.test(product.name) ? (affinities["blazer"] ?? 0) : 0;
    const swipeFeedbackDelta =
      comboAff * 0.5 + catAff * 0.3 + blazerAff * 0.35 + aggressiveLikeBoost + nuancedPenalty;

    // Verified 7-day delivery boost ONLY when retailer provides a verified arrival estimate <= 7 days
    const deliveryBoost =
      preferFastDelivery &&
      typeof product.deliveryEstimateDays === "number" &&
      product.deliveryEstimateDays <= 7
        ? 0.4
        : 0;

    const finalScore = Number(
      (
        baseMean +
        styleBonus +
        seasonBonus +
        customTitleBonus +
        modestBrandBoost +
        swipeFeedbackDelta +
        deliveryBoost
      ).toFixed(6)
    );
    return { ...product, score: finalScore };
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return (orderIndex.get(a.id) ?? 0) - (orderIndex.get(b.id) ?? 0);
  });

  // Hard-deduplicate by canonical product style so a deck never shows
  // multiple colorways of the same garment (keeps the highest-ranked colorway).
  const seenStyles = new Set<string>();
  const dedupedByStyle: RankedProduct[] = [];
  for (const item of scored) {
    const key = canonicalStyleKey(item);
    if (seenStyles.has(key)) continue;
    seenStyles.add(key);
    dedupedByStyle.push(item);
  }

  // Put relevant clothing FIRST and accessories AFTER relevant clothing.
  // If there are no clothing matches, accessories appear cleanly as their own group.
  const clothingPool = dedupedByStyle.filter((p) => !isUnsizedAccessory(p));
  const accessoryPool = dedupedByStyle.filter((p) => isUnsizedAccessory(p));

  const orderPool = (inputPool: RankedProduct[]): RankedProduct[] => {
    const pool = [...inputPool];
    const out: RankedProduct[] = [];
    const RETAILER_TOLERANCE = 0.55;
    const retailerCountsTop10 = new Map<string, number>();

    while (pool.length > 0) {
      const nextPos = out.length;
      const prev = nextPos > 0 ? out[nextPos - 1] : null;
      const recentWindow = out.slice(Math.max(0, out.length - 10));
      const topScore = pool[0].score;

      let chosenIdx = 0;

      if (nextPos > 0) {
        const candidateOk = (c: RankedProduct, strictCap: boolean) => {
          if (prev && c.retailer.toLowerCase() === prev.retailer.toLowerCase()) return false;
          if (recentWindow.some((r) => isNearDuplicate(r, c))) return false;
          if (strictCap && nextPos < 10) {
            const cnt = retailerCountsTop10.get(c.retailer.toLowerCase()) ?? 0;
            if (cnt >= 2) return false;
          }
          return true;
        };

        const idx1 = pool.findIndex(
          (c) => topScore - c.score <= RETAILER_TOLERANCE && candidateOk(c, true)
        );
        if (idx1 !== -1) {
          chosenIdx = idx1;
        } else {
          const idx2 = pool.findIndex(
            (c) => topScore - c.score <= RETAILER_TOLERANCE && candidateOk(c, false)
          );
          if (idx2 !== -1) {
            chosenIdx = idx2;
          } else {
            const idx3 = pool.findIndex((c) => !recentWindow.some((r) => isNearDuplicate(r, c)));
            if (idx3 !== -1) chosenIdx = idx3;
          }
        }
      }

      const picked = pool.splice(chosenIdx, 1)[0];
      if (nextPos < 10) {
        const rk = picked.retailer.toLowerCase();
        retailerCountsTop10.set(rk, (retailerCountsTop10.get(rk) ?? 0) + 1);
      }
      out.push(picked);
    }
    return out;
  };

  const isColdStart =
    preferredStyles.length === 0 &&
    swipes.length < 5 &&
    Object.keys(boardTags || {}).filter((k) => !k.startsWith("brand:")).length === 0;

  const baseOrdered = [
    ...orderPool(clothingPool),
    ...orderPool(accessoryPool),
  ];
  const ordered = isColdStart ? diversifyColdStartAesthetics(baseOrdered) : baseOrdered;
  const batchCap = typeof limit === "number" && limit > 0 ? limit : ordered.length;
  return enforceBatchDiversity(ordered, batchCap);
}
