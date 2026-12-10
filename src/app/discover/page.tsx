import DiscoveryApp from "@/components/DiscoveryApp";
import { getCurrentUser } from "@/lib/auth";
import { LOOP01_FIXTURE_PRODUCTS } from "@/lib/fixtures";
import { rankUnseenProducts } from "@/lib/ranking";
import { getTasteProfile, listProducts, listUserSwipes } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function DiscoverPage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string }>;
}) {
  const [user, params] = await Promise.all([getCurrentUser(), searchParams]);
  const openLookInitially = params?.mode === "look";

  if (!user) {
    return (
      <div className="viewport-shell">
        <DiscoveryApp
          initialUser={null}
          initialDeck={LOOP01_FIXTURE_PRODUCTS}
          initialMode="fixtures"
          initialTotalCatalog={LOOP01_FIXTURE_PRODUCTS.length}
          initialSavedCount={0}
          initialLastDecisionId={null}
          initialBoardStatus="none"
          openLookInitially={openLookInitially}
        />
      </div>
    );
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

  return (
    <div className="viewport-shell">
      <DiscoveryApp
        initialUser={user}
        initialDeck={ranked}
        initialMode={mode}
        initialTotalCatalog={products.length}
        initialSavedCount={savedCount}
        initialLastDecisionId={lastDecision?.id ?? null}
        initialBoardStatus={taste.boardStatus}
        openLookInitially={openLookInitially}
      />
    </div>
  );
}
