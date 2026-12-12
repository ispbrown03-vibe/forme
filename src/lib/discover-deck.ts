import { poolCoverageReport, type CoverageReport } from "./deck/pool-coverage";
import { formatPrice } from "./fixtures";
import {
  getCurrentSeason,
  isUnsizedAccessory,
  isVerificationFresh,
  verifyExistingProductsLive,
} from "./live-discovery";
import { isAllowedDefaultApparel } from "./products/apparel-filter";
import { isImageDisplayable } from "./products/image-permission";
import { enforceBatchDiversity, rankUnseenProducts } from "./ranking";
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
  page: number;
  nextPageToken: string | null;
  hasMore: boolean;
  discoveryMeta: {
    liveSearchRan: boolean;
    storesQueried: string[];
    sourcesQueried: string[];
    sourcesFailed: string[];
    newProductsVerified: number;
    catalogItemsVerified: number;
    poolCoverage: CoverageReport;
    tierBreakdown?: {
      tier1Brand: number;
      tier2Vibe: number;
      tier3SizeBudget: number;
    };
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
  page?: number;
  pageToken?: string | null;
  allowLiveSearch?: boolean;
  forceLiveSearch?: boolean;
  broadenColors?: boolean;
}): Promise<DiscoverDeckResult> {
  const {
    userId,
    excludeIds = [],
    batchOffset = 0,
    page: rawPage,
    pageToken = null,
    allowLiveSearch = true,
    forceLiveSearch = false,
    broadenColors = false,
  } = params;

  const page = typeof rawPage === "number" && Number.isFinite(rawPage) ? Math.max(0, Math.floor(rawPage)) : batchOffset;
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
  const favoredBrandSet = new Set(
    (taste.favoredBrands || []).map((b) => b.trim().toUpperCase()).filter(Boolean)
  );

  const passesBudget = (p: Product): boolean => {
    if (typeof maxBudgetCents === "number" && maxBudgetCents > 0 && p.priceCents > maxBudgetCents) {
      return false;
    }
    if (typeof minBudgetCents === "number" && minBudgetCents > 0 && p.priceCents < minBudgetCents) {
      return false;
    }
    return true;
  };

  const passesSize = (p: Product): boolean => {
    if (p.category.toLowerCase() === "shoes") {
      const reqShoe = (taste.shoeSize || "").trim().toUpperCase();
      if (reqShoe && Array.isArray(p.availableSizes) && p.availableSizes.length > 0) {
        return p.availableSizes.some((s) => s.trim().toUpperCase() === reqShoe);
      }
      return true;
    }
    if (effectiveClothingSizes.length === 0 || isUnsizedAccessory(p)) return true;
    if (
      p.imagePermission === "aggregator" &&
      (!Array.isArray(p.availableSizes) || p.availableSizes.length === 0)
    ) {
      return true;
    }
    return effectiveClothingSizes.some((sz) => resolveRetailerSizeMatch(p, sz).matched);
  };

  const matchesFavoredBrand = (p: Product): boolean => {
    if (favoredBrandSet.size === 0) return false;
    const b = p.brand.trim().toUpperCase();
    const r = p.retailer.trim().toUpperCase();
    if (favoredBrandSet.has(b) || favoredBrandSet.has(r)) return true;
    for (const fav of favoredBrandSet) {
      if (b.includes(fav) || r.includes(fav) || fav.includes(b)) return true;
    }
    return false;
  };

  let workingProducts = initialProducts.filter(passesBudget);
  let liveSearchRan = false;
  let storesQueried: string[] = [];
  let sourcesQueried: string[] = [];
  let sourcesFailed: string[] = [];
  let newProductsVerified = 0;
  let catalogItemsVerified = 0;
  let nextPageToken: string | null = null;

  const activeColors = broadenColors ? [] : (taste.boardSummary?.color ?? []);
  const boardStyles = Array.isArray(taste.boardSummary?.style) ? taste.boardSummary.style : [];

  // Check current eligible Tier 1 (brand) + overall displayable unseen apparel pool before live network search
  const swipedIds = new Set(swipes.map((s) => s.productId));
  const preDisplayableUnseen = workingProducts.filter(
    (p) =>
      p.active &&
      p.shipsToUs &&
      !swipedIds.has(p.id) &&
      !excludeSet.has(p.id) &&
      isAllowedDefaultApparel(p) &&
      isImageDisplayable(p.imagePermission, p.imageUrl) &&
      passesSize(p)
  );
  const preBrandMatches =
    favoredBrandSet.size > 0
      ? preDisplayableUnseen.filter(matchesFavoredBrand).length
      : preDisplayableUnseen.length;

  const shouldRunLiveDiscovery =
    allowLiveSearch &&
    mode === "live-catalog" &&
    (forceLiveSearch ||
      page > 0 ||
      Boolean(pageToken) ||
      preDisplayableUnseen.length < FINITE_DECK_SIZE ||
      (favoredBrandSet.size > 0 && preBrandMatches < FINITE_DECK_SIZE));

  if (shouldRunLiveDiscovery) {
    liveSearchRan = true;

    const unseenBudgetCandidates = rankUnseenProducts({
      products: workingProducts,
      swipes,
      boardTags: taste.boardTags,
      includeDresses: true,
      minBudgetCents,
      maxBudgetCents,
      excludeIds: excludeSet,
    }).filter((p) => !swipedIds.has(p.id) && !isVerificationFresh(p.sizeVerifiedAt));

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
        batchOffset: page,
        page,
        pageToken,
        styleTags: taste.boardSummary.style,
        sizes: effectiveClothingSizes.length > 0 ? effectiveClothingSizes : undefined,
        maxPriceCents: maxBudgetCents,
        limit: 20,
      }),
    ]);

    nextPageToken = sourceSummary.nextPageToken ?? null;

    // Strictly enforce budget BEFORE persisting or ranking for both Shopify and Channel3
    const discoveredProducts = sourceSummary.products
      .map(normalizedToProduct)
      .filter(passesBudget);
    sourcesQueried = sourceSummary.succeededSources;
    sourcesFailed = sourceSummary.failedSources;
    storesQueried = Array.from(new Set(discoveredProducts.map((p) => p.retailer)));
    catalogItemsVerified = catalogUpdates.length;

    const [, persistedLive] = await Promise.all([
      catalogUpdates.length > 0
        ? updateProductVerification(catalogUpdates)
        : Promise.resolve(),
      discoveredProducts.length > 0
        ? upsertDiscoveredProducts(discoveredProducts)
        : Promise.resolve([]),
    ]);

    newProductsVerified = persistedLive.length;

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

  // Detailed candidate pool funnel logging (Requirement E + apparel-only exclusion)
  const beforeFiltering = initialProducts.filter(
    (p) => p.active && p.shipsToUs && !swipedIds.has(p.id) && !excludeSet.has(p.id)
  );
  const allUnseenMerged = workingProducts.filter(
    (p) => p.active && p.shipsToUs && !swipedIds.has(p.id) && !excludeSet.has(p.id)
  );
  const afterApparelFilter = allUnseenMerged.filter((p) => isAllowedDefaultApparel(p));
  const afterDisplayableFilter = afterApparelFilter.filter((p) =>
    isImageDisplayable(p.imagePermission, p.imageUrl)
  );
  const displayablePool =
    afterDisplayableFilter.length > 0 ? afterDisplayableFilter : afterApparelFilter;
  const afterBudgetFilter = displayablePool.filter(passesBudget);
  const afterSizeFilter = afterBudgetFilter.filter(passesSize);
  const afterBrandFilter =
    favoredBrandSet.size > 0
      ? afterSizeFilter.filter(matchesFavoredBrand)
      : afterSizeFilter;

  console.info(
    `[discover-funnel] user=${userId} page=${page} hasToken=${Boolean(pageToken)} ` +
      `beforeFiltering=${beforeFiltering.length} mergedUnseen=${allUnseenMerged.length} ` +
      `afterApparelOnly=${afterApparelFilter.length} afterDisplayableImage=${afterDisplayableFilter.length} ` +
      `afterBudget=${afterBudgetFilter.length} afterSize=${afterSizeFilter.length} afterBrand=${afterBrandFilter.length} ` +
      `brands=[${Array.from(favoredBrandSet).join(",")}] sizes=[${effectiveClothingSizes.join(",")}] ` +
      `budget=${minBudgetCents ?? 0}..${maxBudgetCents ?? "inf"} sourcesOk=[${sourcesQueried.join(",")}]`
  );

  const poolCoverage = poolCoverageReport(
    afterSizeFilter.map((p) => ({
      retailer: p.retailer,
      size: effectiveClothingSizes.join(",") || null,
      priceCents: p.priceCents,
    }))
  );

  // -------------------------------------------------------------------------
  // 3-TIER FALLBACK MATCHING SYSTEM (Requirement B)
  // Always fills up to FINITE_DECK_SIZE (10) unique, unseen, in-budget cards:
  //   Tier 1: Exact Match (Selected Brand + Size + Budget)
  //   Tier 2: Vibe Match  (Gemini style/color tags + Size + Budget, any brand)
  //   Tier 3: Broad Match (Size + Budget only, ranked by taste & swipe feedback)
  // -------------------------------------------------------------------------
  const chosenIds = new Set<string>(excludeSet);
  const deck: Product[] = [];

  // Tier 1: Brand + Size + Budget
  let tier1Count = 0;
  if (favoredBrandSet.size > 0 && afterBrandFilter.length > 0) {
    const tier1 = rankUnseenProducts({
      products: afterBrandFilter,
      swipes,
      boardTags: taste.boardTags,
      includeDresses: true,
      minBudgetCents,
      maxBudgetCents,
      requiredSizes: effectiveClothingSizes,
      shoeSize: taste.shoeSize || undefined,
      preferredStyles: [],
      preferredColors: [],
      preferFastDelivery: Boolean(taste.preferFastDelivery),
      activeSeason,
      excludeIds: chosenIds,
      limit: FINITE_DECK_SIZE,
    });
    for (const item of tier1) {
      if (deck.length >= FINITE_DECK_SIZE) break;
      chosenIds.add(item.id);
      deck.push(item);
      tier1Count += 1;
    }
  }

  // Tier 2: Vibe Match (Gemini style tags + Size + Budget, expanded to other brands)
  // Safely skipped when user skipped Step 1 photo upload (boardStyles is empty)
  let tier2Count = 0;
  if (deck.length < FINITE_DECK_SIZE && boardStyles.length > 0) {
    const tier2 = rankUnseenProducts({
      products: afterSizeFilter,
      swipes,
      boardTags: taste.boardTags,
      includeDresses: true,
      minBudgetCents,
      maxBudgetCents,
      requiredSizes: effectiveClothingSizes,
      shoeSize: taste.shoeSize || undefined,
      preferredStyles: boardStyles,
      preferredColors: [],
      preferFastDelivery: Boolean(taste.preferFastDelivery),
      activeSeason,
      excludeIds: chosenIds,
      limit: FINITE_DECK_SIZE - deck.length,
    });
    for (const item of tier2) {
      if (deck.length >= FINITE_DECK_SIZE) break;
      chosenIds.add(item.id);
      deck.push(item);
      tier2Count += 1;
    }
  }

  // Tier 3: Size + Budget Only (never stops at 3 items or leaves slots empty)
  let tier3Count = 0;
  if (deck.length < FINITE_DECK_SIZE) {
    const tier3 = rankUnseenProducts({
      products: afterSizeFilter,
      swipes,
      boardTags: taste.boardTags,
      includeDresses: true,
      minBudgetCents,
      maxBudgetCents,
      requiredSizes: effectiveClothingSizes,
      shoeSize: taste.shoeSize || undefined,
      preferredStyles: [],
      preferredColors: [],
      preferFastDelivery: Boolean(taste.preferFastDelivery),
      activeSeason,
      excludeIds: chosenIds,
      limit: FINITE_DECK_SIZE - deck.length,
    });
    for (const item of tier3) {
      if (deck.length >= FINITE_DECK_SIZE) break;
      chosenIds.add(item.id);
      deck.push(item);
      tier3Count += 1;
    }
  }

  // Enforce Anti-Variation Diversity across the combined 3-tier batch:
  // max 2 items per brand AND max 2 items per specific category in any batch of 10
  const diversifiedDeck = enforceBatchDiversity(deck, FINITE_DECK_SIZE);

  console.info(
    `[discover-tiers] user=${userId} page=${page} tier1Brand=${tier1Count} tier2Vibe=${tier2Count} ` +
      `tier3SizeBudget=${tier3Count} finalDeck=${diversifiedDeck.length} nextPageToken=${Boolean(nextPageToken)}`
  );

  const hasMore =
    Boolean(nextPageToken) ||
    afterSizeFilter.length > diversifiedDeck.length ||
    page < 12;

  const emptyReason =
    diversifiedDeck.length === 0
      ? buildEmptyReason({ allUnseen: allUnseenMerged, taste, excludeCount: excludeSet.size })
      : null;

  const savedItems = await listSavedProducts(userId);
  const savedCount = savedItems.length;
  const lastDecision = swipes.length > 0 ? swipes[swipes.length - 1] : null;

  return {
    deck: diversifiedDeck,
    mode,
    totalCatalog: workingProducts.length,
    savedCount,
    savedItems: savedItems.slice(0, 10),
    lastDecisionId: lastDecision?.id ?? null,
    boardStatus: taste.boardStatus,
    boardSummary: taste.boardSummary,
    preferredSize: taste.preferredSize,
    preferredSeason: taste.preferredSeason,
    preferredColors: activeColors,
    preferFastDelivery: Boolean(taste.preferFastDelivery),
    activeSeason,
    maxBudgetCents: taste.maxBudgetCents,
    hasSubmittedFeedback: Boolean(existingFeedback || taste.feedbackDismissedAt),
    emptyReason,
    page,
    nextPageToken,
    hasMore,
    discoveryMeta: {
      liveSearchRan,
      storesQueried,
      sourcesQueried,
      sourcesFailed,
      newProductsVerified,
      catalogItemsVerified,
      poolCoverage,
      tierBreakdown: {
        tier1Brand: tier1Count,
        tier2Vibe: tier2Count,
        tier3SizeBudget: tier3Count,
      },
    },
  };
}
