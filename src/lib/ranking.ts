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
 * - Initialize each tag from boardTags at 0..+2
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
 * Deterministic ranking engine (Loop 05):
 * 1. Filter active unseen products (plus explicit budget/category/color/tag filters before ranking)
 * 2. Score each product by mean affinity of its distinct tags (0 for unmatched tags)
 * 3. Stable tie-break using original catalog order / product ID
 * 4. Reserve every 5th card (0-based index 4, 9, 14...) for a different brand OR category
 *    from the preceding card when an eligible alternative exists.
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
    if (!p.active) return false;
    if (!includeSwipedForSearch && seenIds.has(p.id)) return false;
    return matchesFilters(p, filters);
  });

  const scored: RankedProduct[] = eligible.map((product) => {
    const tags = distinctProductTags(product);
    if (tags.length === 0) {
      return { ...product, score: 0 };
    }
    const sum = tags.reduce((acc, t) => acc + (affinities[t] ?? 0), 0);
    const mean = Number((sum / tags.length).toFixed(6));
    return { ...product, score: mean };
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return (orderIndex.get(a.id) ?? 0) - (orderIndex.get(b.id) ?? 0);
  });

  // Diversity rule: every 5th card (index 4, 9, 14...) differs in brand or category from previous card
  const pool = [...scored];
  const result: RankedProduct[] = [];

  while (pool.length > 0) {
    const nextPos = result.length;
    if (nextPos > 0 && (nextPos + 1) % 5 === 0) {
      const prev = result[nextPos - 1];
      const altIdx = pool.findIndex(
        (candidate) =>
          candidate.brand.toLowerCase() !== prev.brand.toLowerCase() ||
          candidate.category.toLowerCase() !== prev.category.toLowerCase()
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
