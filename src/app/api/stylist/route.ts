import { NextResponse } from "next/server";
import { z } from "zod";
import { parseStylistQuery } from "@/lib/ai";
import { getCurrentUser } from "@/lib/auth";
import { rankUnseenProducts } from "@/lib/ranking";
import { getTasteProfile, listProducts, listUserSwipes } from "@/lib/store";

const StylistSchema = z.object({
  query: z.string().trim().min(2, "Describe what you are looking for.").max(240),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = StylistSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Enter a stylist request." },
        { status: 400 }
      );
    }

    const [user, filters, catalog] = await Promise.all([
      getCurrentUser(),
      parseStylistQuery(parsed.data.query),
      listProducts({ activeOnly: true }),
    ]);

    const swipes = user ? await listUserSwipes(user.id) : [];
    const taste = user ? await getTasteProfile(user.id) : null;

    const matched = rankUnseenProducts({
      products: catalog.products,
      swipes,
      boardTags: taste?.boardTags ?? {},
      filters,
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
          "Stylist search is unavailable right now. Regular Discover swiping remains fully usable.",
      },
      { status: 500 }
    );
  }
}
