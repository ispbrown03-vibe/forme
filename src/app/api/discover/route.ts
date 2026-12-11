import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { buildDiscoverDeck } from "@/lib/discover-deck";
import { LOOP01_FIXTURE_PRODUCTS } from "@/lib/fixtures";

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
      savedItems: [],
      lastDecisionId: null,
      boardStatus: "none",
      boardSummary: { style: [], color: [], category: [], silhouette: [] },
      preferredSize: "",
      maxBudgetCents: null,
      emptyReason: null,
      discoveryMeta: {
        liveSearchRan: false,
        storesQueried: [],
        newProductsVerified: 0,
        catalogItemsVerified: 0,
      },
    });
  }

  const excludeParam = url.searchParams.get("exclude") || "";
  const excludeIds = excludeParam
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const batchOffset = Math.max(0, Number(url.searchParams.get("batch") || "0") || 0);
  const allowLiveSearch = url.searchParams.get("live") !== "0";
  const forceLiveSearch = url.searchParams.get("more") === "1";
  const broadenColors = url.searchParams.get("broadenColors") === "1";

  const result = await buildDiscoverDeck({
    userId: user.id,
    excludeIds,
    batchOffset,
    allowLiveSearch,
    forceLiveSearch,
    broadenColors,
  });

  return NextResponse.json({
    authenticated: true,
    ...result,
  });
}

/**
 * POST /api/discover — used by "Show me more" to fetch the next finite batch
 * (up to 10 verified items), excluding all previously shown items and using
 * recent swipes to guide live discovery.
 */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    excludeIds?: unknown;
    batchOffset?: unknown;
    forceLiveSearch?: unknown;
    broadenColors?: unknown;
  };

  const excludeIds = Array.isArray(body.excludeIds)
    ? body.excludeIds.map(String).filter(Boolean).slice(0, 500)
    : [];
  const batchOffset =
    typeof body.batchOffset === "number" && Number.isFinite(body.batchOffset)
      ? Math.max(0, Math.floor(body.batchOffset))
      : 1;
  const forceLiveSearch = body.forceLiveSearch !== false;
  const broadenColors = body.broadenColors === true;

  const result = await buildDiscoverDeck({
    userId: user.id,
    excludeIds,
    batchOffset,
    allowLiveSearch: true,
    forceLiveSearch,
    broadenColors,
  });

  return NextResponse.json({
    authenticated: true,
    ...result,
  });
}
