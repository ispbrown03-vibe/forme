import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { LOOP01_FIXTURE_PRODUCTS } from "@/lib/fixtures";
import { rankUnseenProducts } from "@/lib/ranking";
import {
  getTasteProfile,
  listProducts,
  listUserSwipes,
} from "@/lib/store";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  const url = new URL(request.url);
  const wantFixtures = url.searchParams.get("mode") === "fixtures";

  if (!user || wantFixtures) {
    return NextResponse.json({
      authenticated: Boolean(user),
      mode: "fixtures",
      deck: LOOP01_FIXTURE_PRODUCTS,
      totalCatalog: LOOP01_FIXTURE_PRODUCTS.length,
      savedCount: 0,
      lastDecisionId: null,
      boardStatus: "none",
      boardSummary: { style: [], color: [], category: [], silhouette: [] },
    });
  }

  const [{ products, mode }, swipes, taste] = await Promise.all([
    listProducts({ activeOnly: true }),
    listUserSwipes(user.id),
    getTasteProfile(user.id),
  ]);

  const ranked = rankUnseenProducts({
    products,
    swipes,
    boardTags: taste.boardTags,
  });

  const savedCount = swipes.filter((s) => s.decision === "like").length;
  const lastDecision = swipes.length > 0 ? swipes[swipes.length - 1] : null;

  return NextResponse.json({
    authenticated: true,
    user,
    mode,
    deck: ranked,
    totalCatalog: products.length,
    swipedCount: swipes.length,
    savedCount,
    lastDecisionId: lastDecision?.id ?? null,
    lastDecisionAction: lastDecision?.decision ?? null,
    boardStatus: taste.boardStatus,
    boardSummary: taste.boardSummary,
  });
}
