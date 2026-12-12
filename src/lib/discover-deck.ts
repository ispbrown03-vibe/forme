import { poolCoverageReport, type CoverageReport } from "./deck/pool-coverage";
import { formatPrice } from "./fixtures";
import {
  getCurrentSeason,
  isUnsizedAccessory,
  isVerificationFresh,
  verifyExistingProductsLive,
} from "./live-discovery";
import {
  isAllowedDefaultApparel,
  isBlockedBySeasonHardFilter,
} from "./products/apparel-filter";
import { isImageDisplayable } from "./products/image-permission";
import {
  computeVibeDecay,
  diversifyColdStartAesthetics,
  enforceBatchDiversity,
  extractBlockedCategories,
  rankUnseenProducts,
  specificCategoryKey,
} from "./ranking";
import { resolveRetailerSizeMatch } from "./size-charts";
import { createDefaultSourceRegistry, normalizedToProduct } from "./sources";
import {
  DAILY_SWIPE_LIMIT,
  getDailySwipeUsage,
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
  dailySwipesUsed: number;
  dailySwipeLimit: number;
  dailyResetAt: string | null;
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
  blockedCategories?: string[];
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
    blockedCategories = [],
    batchOffset = 0,
    page: rawPage,
    pageToken = null,
    allowLiveSearch = true,
    forceLiveSearch = false,
    broadenColors = false,
  } = params;

  const page = typeof rawPage === "number" && Number.isFinite(rawPage) ? Math.max(0, Math.floor(rawPage)) : batchOffset;
  const excludeSet = new Set(excludeIds);

  const [{ products: initialProducts, mode }, swipes, taste, existingFeedback, dailyUsage] =
    await Promise.all([
      listProducts({ activeOnly: true, usShippingOnly: true }),
      listUserSwipes(userId),
      getTasteProfile(userId),
      getUserBetaFeedback(userId),
      getDailySwipeUsage(userId),
    ]);

  // 20-Swipe 24-Hour Daily Limit: lock the deck until the 24h window resets
  if (dailyUsage.dailySwipesUsed >= dailyUsage.dailySwipeLimit) {
    const savedItems = await listSavedProducts(userId);
    const lastDecision = swipes.length > 0 ? swipes[swipes.length - 1] : null;
    return {
      deck: [],
      mode,
      totalCatalog: initialProducts.length,
      savedCount: savedItems.length,
      savedItems: savedItems.slice(0, 10),
      lastDecisionId: lastDecision?.id ?? null,
      boardStatus: taste.boardStatus,
      boardSummary: taste.boardSummary,
      preferredSize: taste.preferredSize,
      preferredSeason: taste.preferredSeason,
      preferredColors: taste.boardSummary?.color ?? [],
      preferFastDelivery: Boolean(taste.preferFastDelivery),
      activeSeason: taste.preferredSeason || getCurrentSeason(),
      maxBudgetCents: taste.maxBudgetCents,
      hasSubmittedFeedback: Boolean(existingFeedback || taste.feedbackDismissedAt),
      emptyReason: "You're all caught up for today! Come back tomorrow for a fresh deck.",
      page,
      nextPageToken: null,
      hasMore: false,
      dailySwipesUsed: dailyUsage.dailySwipesUsed,
      dailySwipeLimit: DAILY_SWIPE_LIMIT,
      dailyResetAt: dailyUsage.dailyResetAt,
      discoveryMeta: {
        liveSearchRan: false,
        storesQueried: [],
        sourcesQueried: [],
        sourcesFailed: [],
        newProductsVerified: 0,
        catalogItemsVerified: 0,
        poolCoverage: poolCoverageReport([]),
      },
    };
  }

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

  // Compute hard blockedCategories from session + any "wrong_category" pass swipes
  const allProductsById = new Map(workingProducts.map((p) => [p.id, p]));
  const blockedCatSet = extractBlockedCategories(
    swipes,
    allProductsById,
    blockedCategories
  );
  const blockedCatList = Array.from(blockedCatSet);

  // Detailed candidate pool funnel logging + STRICT HARD FILTERS BEFORE RANKING:
  // (Apparel-Only, Licensed Image, Budget, Size, Winter Hard Filter, Blocked Categories)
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
  const afterHardSeasonAndBlockFilter = afterSizeFilter.filter((p) => {
    if (isBlockedBySeasonHardFilter(p, activeSeason)) return false;
    if (blockedCatSet.size > 0) {
      const specCat = specificCategoryKey(p);
      const baseCat = p.category.trim().toLowerCase();
      if (blockedCatSet.has(specCat) || blockedCatSet.has(baseCat)) return false;
    }
    return true;
  });
  const afterBrandFilter =
    favoredBrandSet.size > 0
      ? afterHardSeasonAndBlockFilter.filter(matchesFavoredBrand)
      : afterHardSeasonAndBlockFilter;

  console.info(
    `[discover-funnel] user=${userId} page=${page} hasToken=${Boolean(pageToken)} ` +
      `beforeFiltering=${beforeFiltering.length} mergedUnseen=${allUnseenMerged.length} ` +
      `afterApparelOnly=${afterApparelFilter.length} afterDisplayableImage=${afterDisplayableFilter.length} ` +
      `afterBudget=${afterBudgetFilter.length} afterSize=${afterSizeFilter.length} ` +
      `afterSeasonAndBlock=${afterHardSeasonAndBlockFilter.length} afterBrand=${afterBrandFilter.length} ` +
      `season=${activeSeason} blockedCats=[${blockedCatList.join(",")}] ` +
      `brands=[${Array.from(favoredBrandSet).join(",")}] sizes=[${effectiveClothingSizes.join(",")}] ` +
      `budget=${minBudgetCents ?? 0}..${maxBudgetCents ?? "inf"} sourcesOk=[${sourcesQueried.join(",")}]`
  );

  const poolCoverage = poolCoverageReport(
    afterHardSeasonAndBlockFilter.map((p) => ({
      retailer: p.retailer,
      size: effectiveClothingSizes.join(",") || null,
      priceCents: p.priceCents,
    }))
  );

  // -------------------------------------------------------------------------
  // 3-TIER FALLBACK + EXPLORATION & SERENDIPITY SYSTEM:
  //   - Vibe Decay: after 30 swipes, initial image tags decay to 0 (swipe data rules 100%)
  //   - Cold Start Diversity: if user skipped photo upload, mix contrasting aesthetics
  //   - 15% Wildcard Exploration: every 10th card (and slot 5 on odd pages) ignores vibe tags
  // -------------------------------------------------------------------------
  const vibeDecay = computeVibeDecay(swipes.length);
  const isColdStart =
    (taste.boardStatus !== "analyzed" || boardStyles.length === 0) &&
    swipes.length < 5;
  const wildcardSlots = page % 2 === 1 ? 2 : 1; // 1 on even pages, 2 on odd pages = 15% average; always includes 10th card
  const coreLimit = Math.max(1, FINITE_DECK_SIZE - wildcardSlots);

  const chosenIds = new Set<string>(excludeSet);
  const coreDeck: Product[] = [];

  // Tier 1: Brand + Size + Budget — capped at 4 slots so every 10-card deck mixes in OTHER brands
  // (breaks the 4-brand loop of Zara/Aritzia/Alo/Lululemon)
  const tier1Cap = Math.min(4, coreLimit);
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
      blockedCategories: blockedCatList,
      excludeIds: chosenIds,
      limit: tier1Cap,
    });
    for (const item of tier1) {
      if (coreDeck.length >= tier1Cap) break;
      chosenIds.add(item.id);
      coreDeck.push(item);
      tier1Count += 1;
    }
  }

  // Prefer non-favored brands for Tier 2 & Tier 3 first so every batch has genuine brand variety
  const otherBrandPool = afterHardSeasonAndBlockFilter.filter(
    (p) => !matchesFavoredBrand(p)
  );
  const tier2And3Pool =
    otherBrandPool.length >= coreLimit - coreDeck.length
      ? otherBrandPool
      : afterHardSeasonAndBlockFilter;

  // Tier 2: Vibe Match (Gemini style tags + Size + Budget, expanded to OTHER brands)
  // Skipped when user skipped photo upload OR after 30 swipes (vibeDecay === 0)
  let tier2Count = 0;
  if (coreDeck.length < coreLimit && boardStyles.length > 0 && vibeDecay > 0) {
    const tier2 = rankUnseenProducts({
      products: tier2And3Pool,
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
      blockedCategories: blockedCatList,
      excludeIds: chosenIds,
      limit: coreLimit - coreDeck.length,
    });
    for (const item of tier2) {
      if (coreDeck.length >= coreLimit) break;
      chosenIds.add(item.id);
      coreDeck.push(item);
      tier2Count += 1;
    }
  }

  // Tier 3: Size + Budget + Season + Unblocked Categories (cold-start mixes aesthetics)
  let tier3Count = 0;
  if (coreDeck.length < coreLimit) {
    const tier3Pool = isColdStart
      ? diversifyColdStartAesthetics(tier2And3Pool)
      : tier2And3Pool;
    const tier3 = rankUnseenProducts({
      products: tier3Pool,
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
      blockedCategories: blockedCatList,
      excludeIds: chosenIds,
      limit: coreLimit - coreDeck.length,
    });
    for (const item of tier3) {
      if (coreDeck.length >= coreLimit) break;
      chosenIds.add(item.id);
      coreDeck.push(item);
      tier3Count += 1;
    }
  }

  // Enforce strict round-robin brand rotation (max 2 per brand, max 2 per category)
  const diversifiedCore = enforceBatchDiversity(
    isColdStart ? diversifyColdStartAesthetics(coreDeck) : coreDeck,
    coreLimit
  );

  // 15% Wildcard Exploration: ignores vibe tags ONLY, strictly obeys Size, Budget, Season & blockedCategories!
  const vibeTagSet = new Set(
    [...boardStyles, ...(taste.boardSummary?.silhouette ?? [])].map((t) =>
      t.trim().toLowerCase()
    )
  );
  const wildcardCandidates = rankUnseenProducts({
    products: afterHardSeasonAndBlockFilter,
    swipes,
    boardTags: {}, // Ignore initial vibe/board tags
    includeDresses: true,
    minBudgetCents,
    maxBudgetCents,
    requiredSizes: effectiveClothingSizes,
    shoeSize: taste.shoeSize || undefined,
    preferredStyles: [], // Ignore vibe tags
    preferredColors: [],
    preferFastDelivery: Boolean(taste.preferFastDelivery),
    activeSeason,
    blockedCategories: blockedCatList,
    excludeIds: chosenIds,
  }).sort((a, b) => {
    const aOutside = a.tags.some((t) => vibeTagSet.has(t.toLowerCase())) ? 0 : 1;
    const bOutside = b.tags.some((t) => vibeTagSet.has(t.toLowerCase())) ? 0 : 1;
    if (bOutside !== aOutside) return bOutside - aOutside;
    return b.score - a.score;
  });

  const wildcards: Product[] = [];
  for (const cand of wildcardCandidates) {
    if (wildcards.length >= wildcardSlots) break;
    if (chosenIds.has(cand.id)) continue;
    chosenIds.add(cand.id);
    wildcards.push(cand);
  }

  // Assemble final 10-card deck: inject wildcard at slot 5 (odd pages) and ALWAYS at slot 10 (index 9)
  const diversifiedDeck: Product[] = [...diversifiedCore];
  if (wildcards.length >= 2 && diversifiedDeck.length >= 4) {
    diversifiedDeck.splice(4, 0, wildcards[0]);
    diversifiedDeck.push(wildcards[1]);
  } else if (wildcards.length >= 1) {
    diversifiedDeck.push(wildcards[0]);
  }

  console.info(
    `[discover-tiers] user=${userId} page=${page} tier1Brand=${tier1Count} tier2Vibe=${tier2Count} ` +
      `tier3SizeBudget=${tier3Count} wildcards=${wildcards.length} vibeDecay=${vibeDecay} ` +
      `coldStart=${isColdStart} finalDeck=${diversifiedDeck.length} nextPageToken=${Boolean(nextPageToken)}`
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
    dailySwipesUsed: dailyUsage.dailySwipesUsed,
    dailySwipeLimit: dailyUsage.dailySwipeLimit,
    dailyResetAt: dailyUsage.dailyResetAt,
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
