import { NextResponse } from "next/server";
import { z } from "zod";
import { parseStylistQuery } from "@/lib/ai";
import { getCurrentUser } from "@/lib/auth";
import {
  isVerificationFresh,
  verifyExistingProductsLive,
} from "@/lib/live-discovery";
import { matchesFilters, rankUnseenProducts } from "@/lib/ranking";
import {
  getTasteProfile,
  listProducts,
  listUserSwipes,
  updateProductVerification,
} from "@/lib/store";

const StylistSchema = z.object({
  query: z.string().trim().min(2, "Describe what you are looking for.").max(240),
  broadenColors: z.boolean().optional(),
});

export async function POST(request: Request) {
  try {
    if (request.headers.get("x-forme-simulate-failure") === "1") {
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

    const swipes = user ? await listUserSwipes(user.id) : [];
    const taste = user ? await getTasteProfile(user.id) : null;
    const requiredSize = taste?.preferredSize?.trim() || undefined;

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
      ...(requiredSize ? { requiredSize } : {}),
    };

    // Enforce the same live stock & size verification used in Discover when a size is set
    let workingProducts = catalog.products;
    if (requiredSize) {
      const preCandidates = workingProducts.filter(
        (p) =>
          p.active &&
          p.shipsToUs &&
          matchesFilters(p, { ...filters, requiredSize: undefined }) &&
          !isVerificationFresh(p.sizeVerifiedAt)
      );
      if (preCandidates.length > 0) {
        const updates = await verifyExistingProductsLive(preCandidates, 12);
        if (updates.length > 0) {
          await updateProductVerification(updates);
          const updateMap = new Map(updates.map((u) => [u.id, u]));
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
      }
    }

    const matched = rankUnseenProducts({
      products: workingProducts,
      swipes,
      boardTags: taste?.boardTags ?? {},
      filters,
      requiredSize,
      maxBudgetCents: filters.maxPriceCents ?? taste?.maxBudgetCents ?? undefined,
      includeSwipedForSearch: true,
    });

    return NextResponse.json({
      filters,
      items: matched,
      totalMatched: matched.length,
      catalogMode: catalog.mode,
    });
  } catch {
    return NextResponse.json(
      {
        error:
          "Ask the Stylist could not complete right now. Your request is still in the box—retry or keep swiping Discover.",
      },
      { status: 503 }
    );
  }
}
