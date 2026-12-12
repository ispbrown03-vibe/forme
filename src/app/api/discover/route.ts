import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { buildDiscoverDeck } from "@/lib/discover-deck";
import { LOOP01_FIXTURE_PRODUCTS } from "@/lib/fixtures";

export const maxDuration = 60;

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
  const pageParam =
    url.searchParams.get("page") ??
    url.searchParams.get("offset") ??
    url.searchParams.get("batch") ??
    "0";
  const page = Math.max(0, Number(pageParam) || 0);
  const pageToken = url.searchParams.get("pageToken") || null;
  const allowLiveSearch = url.searchParams.get("live") !== "0";
  const forceLiveSearch = url.searchParams.get("more") === "1" || page > 0 || Boolean(pageToken);
  const broadenColors = url.searchParams.get("broadenColors") === "1";

  const result = await buildDiscoverDeck({
    userId: user.id,
    excludeIds,
    batchOffset: page,
    page,
    pageToken,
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
 * POST /api/discover — infinite pagination endpoint.
 * Accepts `page` / `offset` / `batchOffset` and `pageToken` (Channel3 cursor),
 * excluding all previously shown items and using recent swipes to guide ranking.
 */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    excludeIds?: unknown;
    blockedCategories?: unknown;
    batchOffset?: unknown;
    page?: unknown;
    offset?: unknown;
    pageToken?: unknown;
    forceLiveSearch?: unknown;
    broadenColors?: unknown;
  };

  const excludeIds = Array.isArray(body.excludeIds)
    ? body.excludeIds.map(String).filter(Boolean).slice(0, 1000)
    : [];
  const blockedCategories = Array.isArray(body.blockedCategories)
    ? body.blockedCategories.map(String).filter(Boolean).slice(0, 30)
    : [];
  const rawPage = body.page ?? body.offset ?? body.batchOffset;
  const page =
    typeof rawPage === "number" && Number.isFinite(rawPage)
      ? Math.max(0, Math.floor(rawPage))
      : 1;
  const pageToken =
    typeof body.pageToken === "string" && body.pageToken.trim()
      ? body.pageToken.trim()
      : null;
  const forceLiveSearch = body.forceLiveSearch !== false;
  const broadenColors = body.broadenColors === true;

  const result = await buildDiscoverDeck({
    userId: user.id,
    excludeIds,
    blockedCategories,
    batchOffset: page,
    page,
    pageToken,
    allowLiveSearch: true,
    forceLiveSearch,
    broadenColors,
  });

  return NextResponse.json({
    authenticated: true,
    ...result,
  });
}
