import { NextResponse } from "next/server";
import { z } from "zod";
import { parseStylistQuery } from "@/lib/ai";
import { getCurrentUser } from "@/lib/auth";
import { isImageDisplayable } from "@/lib/products/image-permission";
import { enforceBatchDiversity, rankUnseenProducts } from "@/lib/ranking";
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

    const [swipes, taste] = await Promise.all([
      user ? listUserSwipes(user.id) : Promise.resolve([]),
      user ? getTasteProfile(user.id) : Promise.resolve(null),
    ]);

    // In Mission Mode, strictly obey the prompt's explicit maxPrice if provided;
    // otherwise fall back to the shopper's saved profile maxBudgetCents.
    const promptBudget = rawFilters.maxPriceCents;
    const profileBudget = taste?.maxBudgetCents ?? undefined;
    const effectiveMaxPriceCents =
      typeof promptBudget === "number" && promptBudget > 0
        ? promptBudget
        : typeof profileBudget === "number" && profileBudget > 0
          ? profileBudget
          : undefined;

    const explicitlyAskedForDresses =
      rawFilters.category === "dresses" ||
      /\b(dress|dresses|gown|sundress|slip dress|maxi dress|midi dress|mini dress)\b/i.test(
        parsed.data.query
      );

    const missionQueryParts = [
      "women",
      rawFilters.occasion,
      rawFilters.season,
      ...(rawFilters.colors ?? []).slice(0, 1),
      rawFilters.category,
    ].filter(Boolean);
    const channel3MissionQuery =
      missionQueryParts.length >= 2
        ? missionQueryParts.join(" ")
        : `women ${parsed.data.query}`;

    // Query Channel3 LIVE for the Mission constraints
    let channel3Products: Product[] = [];
    const channel3 = createChannel3Source();
    if (channel3) {
      try {
        const normalized = await channel3.search({
          queryOverride: channel3MissionQuery,
          maxPriceCents: effectiveMaxPriceCents ?? null,
          limit: 25,
        });
        const converted = normalized.map(normalizedToProduct);
        if (converted.length > 0) {
          channel3Products = await upsertDiscoveredProducts(converted);
        }
      } catch (err) {
        console.error("[stylist/mission] Channel3 search failed:", err);
      }
    }

    // Merge live Channel3 mission items + existing catalog
    const mergedById = new Map<string, Product>();
    for (const p of catalog.products) mergedById.set(p.id, p);
    for (const p of channel3Products) mergedById.set(p.id, p);
    const allCandidates = Array.from(mergedById.values());

    // Hard-filter strictly by maxPrice, requested category, and licensed displayable image
    const hardFiltered = allCandidates.filter((p) => {
      if (!p.active || !p.shipsToUs) return false;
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
      return true;
    });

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
      `[stylist/mission] query="${parsed.data.query}" parsed=${JSON.stringify({
        occasion: rawFilters.occasion ?? null,
        category: rawFilters.category ?? null,
        season: rawFilters.season ?? null,
        maxPrice: effectiveMaxPriceCents ?? null,
      })} channel3=${channel3Products.length} hardFiltered=${hardFiltered.length}`
    );

    // Rank strict matches; if extra tag filters narrow too far, keep hardFiltered (category + maxPrice) so mission succeeds
    const strictMatched = rankUnseenProducts({
      products: hardFiltered,
      swipes,
      boardTags: taste?.boardTags ?? {},
      filters,
      includeDresses: explicitlyAskedForDresses,
      maxBudgetCents: effectiveMaxPriceCents,
      includeSwipedForSearch: true,
      limit: 20,
    });

    const finalPool =
      strictMatched.length >= 3
        ? strictMatched
        : rankUnseenProducts({
            products: hardFiltered,
            swipes,
            boardTags: taste?.boardTags ?? {},
            filters: {
              rawQuery: rawFilters.rawQuery,
              category: rawFilters.category,
              maxPriceCents: effectiveMaxPriceCents,
              source: rawFilters.source,
            },
            includeDresses: explicitlyAskedForDresses,
            maxBudgetCents: effectiveMaxPriceCents,
            includeSwipedForSearch: true,
            limit: 20,
          });

    const diversified = enforceBatchDiversity(finalPool, 15);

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
