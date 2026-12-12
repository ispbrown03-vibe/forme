import DiscoveryApp from "@/components/DiscoveryApp";
import { getCurrentUser } from "@/lib/auth";
import { buildDiscoverDeck } from "@/lib/discover-deck";
import { LOOP01_FIXTURE_PRODUCTS } from "@/lib/fixtures";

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
          initialSavedItems={[]}
          initialLastDecisionId={null}
          initialBoardStatus="none"
          initialPreferredSize=""
          initialMaxBudgetCents={null}
          initialActiveSeason="winter"
          initialPreferredColors={[]}
          initialPreferFastDelivery={false}
          initialHasSubmittedFeedback={false}
          initialEmptyReason={null}
          openLookInitially={openLookInitially}
        />
      </div>
    );
  }

  const result = await buildDiscoverDeck({
    userId: user.id,
    allowLiveSearch: true,
    forceLiveSearch: false,
  });

  return (
    <div className="viewport-shell">
      <DiscoveryApp
        initialUser={user}
        initialDeck={result.deck}
        initialMode={result.mode}
        initialTotalCatalog={result.totalCatalog}
        initialSavedCount={result.savedCount}
        initialSavedItems={result.savedItems}
        initialLastDecisionId={result.lastDecisionId}
        initialBoardStatus={result.boardStatus}
        initialPreferredSize={result.preferredSize}
        initialMaxBudgetCents={result.maxBudgetCents}
        initialActiveSeason={result.activeSeason}
        initialPreferredColors={result.preferredColors}
        initialPreferFastDelivery={result.preferFastDelivery}
        initialHasSubmittedFeedback={result.hasSubmittedFeedback}
        initialEmptyReason={result.emptyReason}
        initialNextPageToken={result.nextPageToken}
        initialHasMore={result.hasMore}
        initialDailySwipesUsed={result.dailySwipesUsed}
        initialDailySwipeLimit={result.dailySwipeLimit}
        initialDailyResetAt={result.dailyResetAt}
        openLookInitially={openLookInitially}
      />
    </div>
  );
}
