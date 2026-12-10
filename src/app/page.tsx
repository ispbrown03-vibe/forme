import DiscoveryApp from "@/components/DiscoveryApp";
import { getCurrentUser } from "@/lib/auth";
import { LOOP01_FIXTURE_PRODUCTS } from "@/lib/fixtures";
import { rankUnseenProducts } from "@/lib/ranking";
import { getTasteProfile, listProducts, listUserSwipes } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await getCurrentUser();

  if (!user) {
    return (
      <DiscoveryApp
        initialUser={null}
        initialDeck={LOOP01_FIXTURE_PRODUCTS}
        initialMode="fixtures"
        initialTotalCatalog={LOOP01_FIXTURE_PRODUCTS.length}
        initialSavedCount={0}
        initialLastDecisionId={null}
        initialBoardStatus="none"
      />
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
    <DiscoveryApp
      initialUser={user}
      initialDeck={ranked}
      initialMode={mode}
      initialTotalCatalog={products.length}
      initialSavedCount={savedCount}
      initialLastDecisionId={lastDecision?.id ?? null}
      initialBoardStatus={taste.boardStatus}
    />
  );
}
