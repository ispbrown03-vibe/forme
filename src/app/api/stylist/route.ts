import { NextResponse } from "next/server";
import { z } from "zod";
import { parseStylistQuery } from "@/lib/ai";
import { getCurrentUser } from "@/lib/auth";
import { isHardBlockedBabyOrKids } from "@/lib/products/apparel-filter";
import { isImageDisplayable } from "@/lib/products/image-permission";
import { enforceBatchDiversity } from "@/lib/ranking";
import { normalizedToProduct } from "@/lib/sources";
import { createChannel3Source } from "@/lib/sources/channel3";
import {
  getTasteProfile,
  listProducts,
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

    const taste = user ? await getTasteProfile(user.id) : null;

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

    // Prioritize whole-internet Channel3 semantic matches FIRST (preserving Channel3 relevance order),
    // then backfill with matching catalog items only if needed.
    const liveMatches = channel3Products.filter(passesMissionHardFilters);
    const seenIds = new Set(liveMatches.map((p) => p.id));
    const catalogBackfill = catalog.products.filter(
      (p) => !seenIds.has(p.id) && passesMissionHardFilters(p)
    );

    const combined = [...liveMatches, ...catalogBackfill];
    const diversified = enforceBatchDiversity(combined, 15);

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
