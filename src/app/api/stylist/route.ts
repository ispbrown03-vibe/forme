import { NextResponse } from "next/server";
import { z } from "zod";
import { parseStylistQuery } from "@/lib/ai";
import { getCurrentUser } from "@/lib/auth";
import { isHardBlockedBabyOrKids } from "@/lib/products/apparel-filter";
import { isImageDisplayable } from "@/lib/products/image-permission";
import {
  buildLikeBoosts,
  buildPassPenalties,
  distinctProductTags,
  enforceBatchDiversity,
  priceBracketKey,
} from "@/lib/ranking";
import { normalizedToProduct } from "@/lib/sources";
import { createChannel3Source } from "@/lib/sources/channel3";
import {
  getTasteProfile,
  listProducts,
  listUserSwipes,
  upsertDiscoveredProducts,
} from "@/lib/store";
import type { Product } from "@/lib/types";

export const maxDuration = 60;

const StylistSchema = z.object({
  query: z.string().trim().min(2, "Describe what you are looking for.").max(240),
  broadenColors: z.boolean().optional(),
});

const BEACH_VACATION_MISMATCH_REGEX =
  /\b(denim|jean|jeans|wool|fleece|puffer|parka|turtleneck|corduroy|sweatshirt|hoodie|flannel|thermal|cargo|workwear)\b/i;

const WINTER_OCCASION_MISMATCH_REGEX =
  /\b(sundress|beach|bikini|swimsuit|swimwear|linen|strapless|halter|tube top)\b/i;

function stripPriceClause(raw: string): string {
  return raw
    .replace(/\b(under|below|less than|max|up to|over|above)\s*\$?\s*\d+(?:\.\d+)?\b/gi, "")
    .replace(/\$\s*\d+(?:\.\d+)?/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function matchesMissionOccasionAndSeason(
  product: Product,
  rawQuery: string,
  occasion?: string,
  season?: string
): boolean {
  const missionText = `${rawQuery} ${occasion || ""} ${season || ""}`.toLowerCase();
  const prodText = `${product.name} ${product.tags.join(" ")}`.toLowerCase();

  // Warm-weather / beach / vacation / resort mission: exclude denim, wool, winter/heavy fabrics
  if (/\b(beach|vacation|resort|tropical|summer|pool|coastal|island)\b/.test(missionText)) {
    if (BEACH_VACATION_MISMATCH_REGEX.test(prodText)) {
      return false;
    }
  }

  // Winter mission: exclude beach/linen/sundress unless user asked for beach
  if (
    /\b(winter|cold|snow)\b/.test(missionText) &&
    !/\b(beach|vacation|resort|tropical)\b/.test(missionText)
  ) {
    if (WINTER_OCCASION_MISMATCH_REGEX.test(prodText)) {
      return false;
    }
  }

  return true;
}

export async function POST(request: Request) {
  try {
    if (request.headers.get("x-dressvo-simulate-failure") === "1") {
      return NextResponse.json(
        {
          error:
            "Ask the Stylist is temporarily unavailable. Your request is still in the box—retry or return to regular swiping.",
        },
        { status: 503 }
      );
    }

    const body = await request.json();
    const parsed = StylistSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Enter a stylist request." },
        { status: 400 }
      );
    }

    const [user, rawFilters, catalog] = await Promise.all([
      getCurrentUser(),
      parseStylistQuery(parsed.data.query),
      listProducts({ activeOnly: true, usShippingOnly: true }),
    ]);

    const [taste, swipes] = await Promise.all([
      user ? getTasteProfile(user.id) : Promise.resolve(null),
      user ? listUserSwipes(user.id) : Promise.resolve([]),
    ]);

    // HARD maxPrice constraint: strictly honor prompt's explicit maxPrice (e.g. under $50 -> 5000 cents)
    const promptBudget = rawFilters.maxPriceCents;
    const profileBudget = taste?.maxBudgetCents ?? undefined;
    const effectiveMaxPriceCents =
      typeof promptBudget === "number" && promptBudget > 0
        ? promptBudget
        : typeof profileBudget === "number" && profileBudget > 0
          ? profileBudget
          : undefined;

    // Build whole-internet semantic query (IGNORING user's onboarding brands!)
    const cleanedSemantic = stripPriceClause(parsed.data.query);
    const channel3MissionQuery = cleanedSemantic
      ? `women ${cleanedSemantic}`
      : `women ${[rawFilters.occasion, rawFilters.season, rawFilters.category].filter(Boolean).join(" ")}`;

    // Query Channel3 LIVE across ALL retailers (no brand restriction)
    let channel3Products: Product[] = [];
    const channel3 = createChannel3Source();
    if (channel3) {
      try {
        const normalized = await channel3.search({
          queryOverride: channel3MissionQuery,
          maxPriceCents: effectiveMaxPriceCents ?? null,
          limit: 30,
        });
        const converted = normalized.map(normalizedToProduct);
        if (converted.length > 0) {
          channel3Products = await upsertDiscoveredProducts(converted);
        }
      } catch (err) {
        console.error("[stylist/mission] Channel3 search failed:", err);
      }
    }

    // Hard-filter helper: strictly obeys maxPrice, category, occasion/season, non-baby, and licensed image
    const passesMissionHardFilters = (p: Product): boolean => {
      if (!p.active || !p.shipsToUs) return false;
      if (isHardBlockedBabyOrKids(p)) return false;
      if (!isImageDisplayable(p.imagePermission, p.imageUrl)) return false;
      if (
        typeof effectiveMaxPriceCents === "number" &&
        effectiveMaxPriceCents > 0 &&
        p.priceCents > effectiveMaxPriceCents
      ) {
        return false;
      }
      if (
        rawFilters.category &&
        p.category.toLowerCase() !== rawFilters.category.toLowerCase()
      ) {
        return false;
      }
      if (
        !matchesMissionOccasionAndSeason(
          p,
          parsed.data.query,
          rawFilters.occasion,
          rawFilters.season
        )
      ) {
        return false;
      }
      return true;
    };

    // Prioritize whole-internet Channel3 semantic matches FIRST, then catalog backfill
    const liveMatches = channel3Products.filter(passesMissionHardFilters);
    const seenIds = new Set(liveMatches.map((p) => p.id));
    const catalogBackfill = catalog.products.filter(
      (p) => !seenIds.has(p.id) && passesMissionHardFilters(p)
    );
    const combined = [...liveMatches, ...catalogBackfill];

    // -------------------------------------------------------------------------
    // AGENT MEMORY: Layer the user's swipe history (passPenalties + likeBoosts +
    // liked brands) on top of the whole-internet mission results.
    // -------------------------------------------------------------------------
    const allProductsById = new Map<string, Product>();
    for (const p of catalog.products) allProductsById.set(p.id, p);
    for (const p of channel3Products) allProductsById.set(p.id, p);

    const passPenalties = buildPassPenalties(swipes, allProductsById);
    const likeBoosts = buildLikeBoosts(swipes, allProductsById);

    const likedBrandCounts = new Map<string, number>();
    for (const s of swipes) {
      if (s.decision !== "like") continue;
      const prod = allProductsById.get(s.productId);
      if (!prod) continue;
      const b = prod.brand.trim().toLowerCase();
      if (b) likedBrandCounts.set(b, (likedBrandCounts.get(b) ?? 0) + 1);
    }

    const memoryScored = combined.map((product, idx) => {
      // Base semantic relevance score from whole-internet Channel3 order
      const baseRelevance = Math.max(0, (combined.length - idx) * 2);
      const color = product.color.trim().toLowerCase();
      const brand = product.brand.trim().toLowerCase();
      const tags = distinctProductTags(product);

      // Apply attribute pass penalties (color -50, style -40, fit -35, priceBracket -50)
      // Note: Do not apply categoryPenalty against the explicitly requested mission category
      const colorPenalty = color ? (passPenalties.color[color] ?? 0) : 0;
      const stylePenalty = tags.reduce((acc, t) => acc + (passPenalties.style[t] ?? 0), 0);
      const fitPenalty = tags.reduce((acc, t) => acc + (passPenalties.fit[t] ?? 0), 0);
      const pricePenalty = passPenalties.priceBracket[priceBracketKey(product.priceCents)] ?? 0;

      // Apply positive like boosts (color, style/silhouette, and previously liked brands)
      const colorBoost = color ? Math.min(100, likeBoosts.color[color] ?? 0) : 0;
      const styleBoost = Math.min(
        100,
        tags.reduce((acc, t) => acc + (likeBoosts.style[t] ?? 0), 0)
      );
      const likedBrandCount = likedBrandCounts.get(brand) ?? 0;
      const brandBoost = Math.min(90, likedBrandCount * 30);

      const memoryScore =
        baseRelevance +
        colorPenalty +
        stylePenalty +
        fitPenalty +
        pricePenalty +
        colorBoost +
        styleBoost +
        brandBoost;

      return { product, memoryScore, idx };
    });

    memoryScored.sort((a, b) =>
      b.memoryScore !== a.memoryScore ? b.memoryScore - a.memoryScore : a.idx - b.idx
    );

    const diversified = enforceBatchDiversity(
      memoryScored.map((m) => m.product),
      15
    );

    const filters = {
      ...(parsed.data.broadenColors
        ? {
            ...rawFilters,
            color: undefined,
            colors: [],
            tags: [],
            broadened: true,
          }
        : rawFilters),
      ...(typeof effectiveMaxPriceCents === "number"
        ? { maxPriceCents: effectiveMaxPriceCents }
        : {}),
    };

    console.info(
      `[stylist/mission] query="${channel3MissionQuery}" parsed=${JSON.stringify({
        occasion: rawFilters.occasion ?? null,
        category: rawFilters.category ?? null,
        season: rawFilters.season ?? null,
        maxPrice: effectiveMaxPriceCents ?? null,
      })} channel3Raw=${channel3Products.length} liveMatches=${liveMatches.length} final=${diversified.length}`
    );

    return NextResponse.json({
      mission: {
        prompt: parsed.data.query,
        occasion: rawFilters.occasion ?? null,
        category: rawFilters.category ?? null,
        season: rawFilters.season ?? null,
        maxPrice: effectiveMaxPriceCents ?? null,
      },
      filters,
      items: diversified,
      totalMatched: diversified.length,
      catalogMode: catalog.mode,
    });
  } catch (err) {
    console.error("[stylist/mission] error:", err);
    return NextResponse.json(
      {
        error:
          "Ask the Stylist could not complete right now. Your request is still in the box—retry or keep swiping Discover.",
      },
      { status: 503 }
    );
  }
}
