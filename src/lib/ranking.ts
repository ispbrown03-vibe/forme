import type { Product, StylistFilters, SwipeDecision } from "./types";

export interface RankedProduct extends Product {
  score: number;
}

export function clampAffinity(value: number): number {
  return Math.max(-5, Math.min(5, value));
}

export function distinctProductTags(product: Product): string[] {
  const set = new Set<string>();
  for (const raw of product.tags) {
    const t = raw.trim().toLowerCase();
    if (t) set.add(t);
  }
  if (product.category) set.add(product.category.trim().toLowerCase());
  if (product.color) set.add(product.color.trim().toLowerCase());
  if (product.brand) set.add(`brand:${product.brand.trim().toLowerCase()}`);
  return Array.from(set);
}

/**
 * Deterministic tag affinity table:
 * - Initialize each tag from boardTags/preferences at 0..+2 (favorite brands act as +2 boost)
 * - Add +2 for each liked item containing that tag
 * - Subtract 1 for each passed item containing that tag
 * - Clamp combined affinity to [-5, +5]
 */
export function buildTagAffinities(
  boardTags: Record<string, number>,
  swipes: SwipeDecision[],
  productsById: Map<string, Product>
): Record<string, number> {
  const raw: Record<string, number> = {};

  for (const [tag, weight] of Object.entries(boardTags || {})) {
    const key = tag.trim().toLowerCase();
    if (!key) continue;
    const boundedBoard = Math.max(0, Math.min(2, Number(weight) || 0));
    raw[key] = boundedBoard;
  }

  for (const swipe of swipes) {
    const product = productsById.get(swipe.productId);
    if (!product) continue;
    const delta = swipe.decision === "like" ? 2 : -1;
    for (const tag of distinctProductTags(product)) {
      raw[tag] = (raw[tag] ?? 0) + delta;
    }
  }

  const clamped: Record<string, number> = {};
  for (const [tag, score] of Object.entries(raw)) {
    clamped[tag] = clampAffinity(score);
  }
  return clamped;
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
    filters.category &&
    product.category.toLowerCase() !== filters.category.toLowerCase()
  ) {
    return false;
  }
  if (filters.color) {
    const c = filters.color.toLowerCase();
    const productTags = distinctProductTags(product);
    const colorMatches =
      product.color.toLowerCase() === c ||
      productTags.includes(c) ||
      product.name.toLowerCase().includes(c);
    if (!colorMatches) return false;
  }
  if (filters.tags && filters.tags.length > 0) {
    const productTags = new Set(distinctProductTags(product));
    const haystack = `${product.name} ${product.brand} ${product.category} ${product.color}`.toLowerCase();
    for (const requiredTag of filters.tags) {
      const normalized = requiredTag.toLowerCase();
      if (!productTags.has(normalized) && !haystack.includes(normalized.replace(/-/g, " "))) {
        return false;
      }
    }
  }

  return true;
}

/**
 * Deterministic ranking engine with verified US shipping + retailer mixing:
 * 1. Enforce active && shipsToUs === true (exclude unknown/non-US shipping)
 * 2. Apply explicit budget/category/color/tag filters strictly BEFORE ranking
 * 3. Score each product by mean affinity of its distinct tags (+ favorite brand boost)
 * 4. Stable tie-break using catalog order
 * 5. Retailer mixing across the deck (especially first 10 cards): avoid back-to-back
 *    cards from the same retailer whenever a comparably relevant alternative exists
 *    (within score delta <= 0.75 of the top remaining item), and keep every 5th card
 *    diverse in brand/category.
 */
export function rankUnseenProducts(params: {
  products: Product[];
  swipes: SwipeDecision[];
  boardTags: Record<string, number>;
  filters?: StylistFilters | null;
  includeSwipedForSearch?: boolean;
}): RankedProduct[] {
  const { products, swipes, boardTags, filters, includeSwipedForSearch = false } = params;

  const productsById = new Map<string, Product>();
  const orderIndex = new Map<string, number>();
  products.forEach((p, idx) => {
    productsById.set(p.id, p);
    orderIndex.set(p.id, idx);
  });

  const seenIds = new Set(swipes.map((s) => s.productId));
  const affinities = buildTagAffinities(boardTags, swipes, productsById);

  const eligible = products.filter((p) => {
    if (!p.active || !p.shipsToUs) return false;
    if (!includeSwipedForSearch && seenIds.has(p.id)) return false;
    return matchesFilters(p, filters);
  });

  const scored: RankedProduct[] = eligible.map((product) => {
    const tags = distinctProductTags(product);
    if (tags.length === 0) {
      return { ...product, score: 0 };
    }
    const sum = tags.reduce((acc, t) => acc + (affinities[t] ?? 0), 0);
    // Favorite brand acts as an explicit boost on top of tag mean
    const brandBoost = (affinities[`brand:${product.brand.trim().toLowerCase()}`] ?? 0) * 0.25;
    const mean = Number((sum / tags.length + brandBoost).toFixed(6));
    return { ...product, score: mean };
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return (orderIndex.get(a.id) ?? 0) - (orderIndex.get(b.id) ?? 0);
  });

  const pool = [...scored];
  const result: RankedProduct[] = [];
  const RETAILER_MIX_TOLERANCE = 0.75;

  while (pool.length > 0) {
    const nextPos = result.length;
    if (nextPos === 0) {
      result.push(pool.shift()!);
      continue;
    }

    const prev = result[nextPos - 1];
    const topScore = pool[0].score;
    const isFifthCard = (nextPos + 1) % 5 === 0;

    if (isFifthCard) {
      const altIdx = pool.findIndex(
        (c) =>
          c.retailer.toLowerCase() !== prev.retailer.toLowerCase() &&
          (c.brand.toLowerCase() !== prev.brand.toLowerCase() ||
            c.category.toLowerCase() !== prev.category.toLowerCase())
      );
      if (altIdx !== -1) {
        result.push(pool.splice(altIdx, 1)[0]);
        continue;
      }
    }

    // Avoid back-to-back same retailer when a comparably relevant alternative exists
    if (pool[0].retailer.toLowerCase() === prev.retailer.toLowerCase()) {
      const altIdx = pool.findIndex(
        (c) =>
          c.retailer.toLowerCase() !== prev.retailer.toLowerCase() &&
          topScore - c.score <= RETAILER_MIX_TOLERANCE
      );
      if (altIdx !== -1) {
        result.push(pool.splice(altIdx, 1)[0]);
        continue;
      }
    }

    result.push(pool.shift()!);
  }

  return result;
}
