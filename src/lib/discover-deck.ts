import { poolCoverageReport, type CoverageReport } from "./deck/pool-coverage";
import { formatPrice } from "./fixtures";
import {
  getCurrentSeason,
  isUnsizedAccessory,
  isVerificationFresh,
  verifyExistingProductsLive,
} from "./live-discovery";
import { isImageDisplayable } from "./products/image-permission";
import { rankUnseenProducts } from "./ranking";
import { resolveRetailerSizeMatch } from "./size-charts";
import { createDefaultSourceRegistry, normalizedToProduct } from "./sources";
import {
  getTasteProfile,
  getUserBetaFeedback,
  listProducts,
  listSavedProducts,
  listUserSwipes,
  updateProductVerification,
  upsertDiscoveredProducts,
} from "./store";
import type { Product, SeasonOption, TasteProfile } from "./types";

export const FINITE_DECK_SIZE = 10;

export interface DiscoverDeckResult {
  deck: Product[];
  mode: "live-catalog" | "fixtures";
  totalCatalog: number;
  savedCount: number;
  savedItems: Product[];
  lastDecisionId: string | null;
  boardStatus: TasteProfile["boardStatus"];
  boardSummary: TasteProfile["boardSummary"];
  preferredSize: string;
  preferredSeason: SeasonOption;
  preferredColors: string[];
  preferFastDelivery: boolean;
  activeSeason: "winter" | "spring" | "summer" | "fall";
  maxBudgetCents: number | null;
  hasSubmittedFeedback: boolean;
  emptyReason: string | null;
  discoveryMeta: {
    liveSearchRan: boolean;
    storesQueried: string[];
    sourcesQueried: string[];
    sourcesFailed: string[];
    newProductsVerified: number;
    catalogItemsVerified: number;
    poolCoverage: CoverageReport;
  };
}

function buildEmptyReason(params: {
  allUnseen: Product[];
  taste: TasteProfile;
  excludeCount: number;
}): string {
  const { allUnseen, taste, excludeCount } = params;
  const budget = taste.maxBudgetCents;
  const size = taste.preferredSize;

  const withinBudget =
    typeof budget === "number" && budget > 0
      ? allUnseen.filter((p) => p.priceCents <= budget)
      : allUnseen;

  const withinSize = size
    ? withinBudget.filter(
        (p) => isUnsizedAccessory(p) || resolveRetailerSizeMatch(p, size).matched
      )
    : withinBudget;

  if (allUnseen.length === 0 && excludeCount > 0) {
    return "You’ve seen all currently verified matches. Edit your Style Profile or adjust size/budget to explore more.";
  }

  if (budget && size && withinBudget.length === 0) {
    return `No verified US-shipping items were found under ${formatPrice(budget)} (size ${size}). Raise your budget or clear the cap in your Style Profile.`;
  }

  if (budget && withinBudget.length === 0) {
    return `No verified US-shipping items were found under ${formatPrice(budget)}. Raise your budget or remove the cap in your Style Profile.`;
  }

  if (size && withinSize.length === 0) {
    const budgetPart = budget ? ` under ${formatPrice(budget)}` : "";
    return `No verified items were confirmed in stock in size ${size}${budgetPart}. Try skipping size, choosing another size, or raising your budget in your Style Profile.`;
  }

  return "No verified US-shipping matches fit your current filters. Adjust your Style Profile to broaden results.";
}

export async function buildDiscoverDeck(params: {
  userId: string;
  excludeIds?: string[];
  batchOffset?: number;
  allowLiveSearch?: boolean;
  forceLiveSearch?: boolean;
  broadenColors?: boolean;
}): Promise<DiscoverDeckResult> {
  const {
    userId,
    excludeIds = [],
    batchOffset = 0,
    allowLiveSearch = true,
    forceLiveSearch = false,
    broadenColors = false,
  } = params;

  const excludeSet = new Set(excludeIds);

  const [{ products: initialProducts, mode }, swipes, taste, existingFeedback] =
    await Promise.all([
      listProducts({ activeOnly: true, usShippingOnly: true }),
      listUserSwipes(userId),
      getTasteProfile(userId),
      getUserBetaFeedback(userId),
    ]);

  const activeSeason = taste.preferredSeason || getCurrentSeason();
  const effectiveClothingSizes =
    Array.isArray(taste.clothingSizes) && taste.clothingSizes.length > 0
      ? taste.clothingSizes
      : taste.preferredSize
        ? [taste.preferredSize]
        : [];
  const minBudgetCents = taste.minBudgetCents ?? null;
  const maxBudgetCents = taste.maxBudgetCents ?? null;

  const passesBudget = (p: Product): boolean => {
    if (typeof maxBudgetCents === "number" && maxBudgetCents > 0 && p.priceCents > maxBudgetCents) {
      return false;
    }
    if (typeof minBudgetCents === "number" && minBudgetCents > 0 && p.priceCents < minBudgetCents) {
      return false;
    }
    return true;
  };

  let workingProducts = initialProducts.filter(passesBudget);
  let liveSearchRan = false;
  let storesQueried: string[] = [];
  let sourcesQueried: string[] = [];
  let sourcesFailed: string[] = [];
  let newProductsVerified = 0;
  let catalogItemsVerified = 0;

  const activeColors = broadenColors ? [] : taste.boardSummary.color;

  // Prefer products with licensed displayable images (affiliate_feed, aggregator, owned)
  const displayableInitial = workingProducts.filter((p) =>
    isImageDisplayable(p.imagePermission, p.imageUrl)
  );
  const preRankPool = displayableInitial.length > 0 ? displayableInitial : workingProducts;

  // Check current eligible pool before running any live network requests
  const preRanked = rankUnseenProducts({
    products: preRankPool,
    swipes,
    boardTags: taste.boardTags,
    includeDresses: true,
    minBudgetCents,
    maxBudgetCents,
    requiredSizes: effectiveClothingSizes,
    shoeSize: taste.shoeSize || undefined,
    preferredStyles: taste.boardSummary.style,
    preferredColors: activeColors,
    preferFastDelivery: Boolean(taste.preferFastDelivery),
    activeSeason,
    excludeIds: excludeSet,
    limit: FINITE_DECK_SIZE,
  });

  const aggregatorInPre = preRanked.filter(
    (p) => p.imagePermission === "aggregator"
  ).length;
  const strongStyleMatches = preRanked.filter((p) => p.score >= 0.6).length;

  const shouldRunLiveDiscovery =
    allowLiveSearch &&
    mode === "live-catalog" &&
    (forceLiveSearch ||
      batchOffset > 0 ||
      preRanked.length < FINITE_DECK_SIZE ||
      aggregatorInPre < 3 ||
      strongStyleMatches < 6);

  if (shouldRunLiveDiscovery) {
    liveSearchRan = true;

    // 1. In parallel: (a) live-verify stale Neon catalog candidates if size is set,
    //    and (b) discover & verify live products from Channel3 + Shopify via SourceRegistry.
    const swipedSet = new Set(swipes.map((s) => s.productId));
    const unseenBudgetCandidates = rankUnseenProducts({
      products: workingProducts,
      swipes,
      boardTags: taste.boardTags,
      minBudgetCents,
      maxBudgetCents,
      preferredStyles: taste.boardSummary.style,
      excludeIds: excludeSet,
    }).filter((p) => !swipedSet.has(p.id) && !isVerificationFresh(p.sizeVerifiedAt));

    const registry = createDefaultSourceRegistry();

    const [catalogUpdates, sourceSummary] = await Promise.all([
      effectiveClothingSizes.length > 0
        ? verifyExistingProductsLive(unseenBudgetCandidates, 12)
        : Promise.resolve([]),
      registry.searchAllWithMeta({
        taste,
        swipes,
        existingProducts: workingProducts,
        excludeIds: excludeSet,
        batchOffset,
        styleTags: taste.boardSummary.style,
        sizes: effectiveClothingSizes.length > 0 ? effectiveClothingSizes : undefined,
        maxPriceCents: maxBudgetCents,
        limit: 20,
      }),
    ]);

    // Strictly enforce budget BEFORE persisting or ranking for both Shopify and Channel3
    const discoveredProducts = sourceSummary.products
      .map(normalizedToProduct)
      .filter(passesBudget);
    sourcesQueried = sourceSummary.succeededSources;
    sourcesFailed = sourceSummary.failedSources;
    storesQueried = Array.from(new Set(discoveredProducts.map((p) => p.retailer)));
    catalogItemsVerified = catalogUpdates.length;

    // Persist verified catalog size/price updates + newly discovered products into Neon
    const [, persistedLive] = await Promise.all([
      catalogUpdates.length > 0
        ? updateProductVerification(catalogUpdates)
        : Promise.resolve(),
      discoveredProducts.length > 0
        ? upsertDiscoveredProducts(discoveredProducts)
        : Promise.resolve([]),
    ]);

    newProductsVerified = persistedLive.length;

    // Merge updates in memory so we don't need an extra full DB roundtrip
    if (catalogUpdates.length > 0) {
      const updateMap = new Map(catalogUpdates.map((u) => [u.id, u]));
      workingProducts = workingProducts.map((p) => {
        const u = updateMap.get(p.id);
        if (!u) return p;
        return {
          ...p,
          availableSizes: u.availableSizes,
          sizeVerifiedAt: u.sizeVerifiedAt,
          priceCents: u.priceCents ?? p.priceCents,
          active: u.active ?? p.active,
        };
      });
    }

    if (persistedLive.length > 0) {
      const byId = new Map(workingProducts.map((p) => [p.id, p]));
      for (const lp of persistedLive) {
        if (passesBudget(lp)) {
          byId.set(lp.id, lp);
        }
      }
      workingProducts = Array.from(byId.values());
    }
  }

  // Strictly enforce budget & licensed displayable images BEFORE ranking
  workingProducts = workingProducts.filter(passesBudget);
  const displayableProducts = workingProducts.filter((p) =>
    isImageDisplayable(p.imagePermission, p.imageUrl)
  );
  const rankingPool =
    displayableProducts.length > 0 ? displayableProducts : workingProducts;

  const swipedIds = new Set(swipes.map((s) => s.productId));
  const allUnseen = rankingPool.filter(
    (p) => p.active && p.shipsToUs && !swipedIds.has(p.id) && !excludeSet.has(p.id)
  );

  // Pre-ranking pool coverage diagnostic (eligible by budget + size before retailer cap)
  const preRankingCandidates = allUnseen.filter((p) => {
    if (!passesBudget(p)) return false;
    if (effectiveClothingSizes.length > 0 && !isUnsizedAccessory(p)) {
      const isAggregatorNoSizes =
        p.imagePermission === "aggregator" &&
        (!Array.isArray(p.availableSizes) || p.availableSizes.length === 0);
      if (
        !isAggregatorNoSizes &&
        !effectiveClothingSizes.some((sz) => resolveRetailerSizeMatch(p, sz).matched)
      ) {
        return false;
      }
    }
    return true;
  });

  const poolCoverage = poolCoverageReport(
    preRankingCandidates.map((p) => ({
      retailer: p.retailer,
      size: effectiveClothingSizes.join(",") || null,
      priceCents: p.priceCents,
    }))
  );

  console.info(
    `[pool-coverage] user=${userId} size=${effectiveClothingSizes.join(",") || "any"} budget=${maxBudgetCents ?? "none"} ` +
      `total=${poolCoverage.total} distinctRetailers=${poolCoverage.distinctRetailers}/${poolCoverage.retailersNeededForDeck} ` +
      `topRetailer=${poolCoverage.topRetailer ?? "none"} (${poolCoverage.topRetailerSharePercent}%) ` +
      `concentrated=${poolCoverage.isConcentrated}`
  );

  // Final deterministic ranking with strict budget, multi-size, shoe size, feedback loop, and <= 10 batch limit
  const deck = rankUnseenProducts({
    products: rankingPool,
    swipes,
    boardTags: taste.boardTags,
    includeDresses: true,
    minBudgetCents,
    maxBudgetCents,
    requiredSizes: effectiveClothingSizes,
    shoeSize: taste.shoeSize || undefined,
    preferredStyles: taste.boardSummary.style,
    preferredColors: activeColors,
    preferFastDelivery: Boolean(taste.preferFastDelivery),
    activeSeason,
    excludeIds: excludeSet,
    limit: FINITE_DECK_SIZE,
  });

  const emptyReason =
    deck.length === 0
      ? buildEmptyReason({ allUnseen, taste, excludeCount: excludeSet.size })
      : null;

  const savedItems = await listSavedProducts(userId);
  const savedCount = swipes.filter((s) => s.decision === "like").length;
  const lastDecision = swipes.length > 0 ? swipes[swipes.length - 1] : null;

  return {
    deck,
    mode,
    totalCatalog: workingProducts.length,
    savedCount,
    savedItems: savedItems.slice(0, 10),
    lastDecisionId: lastDecision?.id ?? null,
    boardStatus: taste.boardStatus,
    boardSummary: taste.boardSummary,
    preferredSize: taste.preferredSize,
    preferredSeason: taste.preferredSeason,
    preferredColors: taste.boardSummary.color,
    preferFastDelivery: Boolean(taste.preferFastDelivery),
    activeSeason,
    maxBudgetCents: taste.maxBudgetCents,
    hasSubmittedFeedback: Boolean(existingFeedback || taste.feedbackDismissedAt),
    emptyReason,
    discoveryMeta: {
      liveSearchRan,
      storesQueried,
      sourcesQueried,
      sourcesFailed,
      newProductsVerified,
      catalogItemsVerified,
      poolCoverage,
    },
  };
}
