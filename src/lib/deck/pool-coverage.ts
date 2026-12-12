export type CoverageItem = {
  retailer: string;
  size?: string | null;
  priceCents?: number | null;
};

export type CoverageReport = {
  total: number;
  distinctRetailers: number;
  perRetailer: Record<string, number>;
  topRetailer: string | null;
  topRetailerShare: number;
  topRetailerSharePercent: number;
  /** True when one retailer supplies more than 50% of the candidate pool. */
  isConcentrated: boolean;
  /** How many distinct retailers are needed for a 10-slot deck at 2 cards per retailer. */
  retailersNeededForDeck: number;
};

const DECK_SLOTS = 10;
const MAX_PER_RETAILER = 2;
const CONCENTRATION_THRESHOLD = 0.5;

export function poolCoverageReport(items: CoverageItem[]): CoverageReport {
  const perRetailer: Record<string, number> = {};
  for (const item of items) {
    const key = item.retailer || "Unknown";
    perRetailer[key] = (perRetailer[key] ?? 0) + 1;
  }

  const total = items.length;
  const entries = Object.entries(perRetailer);
  const distinctRetailers = entries.length;

  let topRetailer: string | null = null;
  let largest = 0;
  for (const [retailer, count] of entries) {
    if (count > largest) {
      largest = count;
      topRetailer = retailer;
    }
  }

  const topRetailerShare = total === 0 ? 0 : largest / total;
  const topRetailerSharePercent = Math.round(topRetailerShare * 1000) / 10;

  return {
    total,
    distinctRetailers,
    perRetailer,
    topRetailer,
    topRetailerShare,
    topRetailerSharePercent,
    isConcentrated: topRetailerShare > CONCENTRATION_THRESHOLD,
    retailersNeededForDeck: Math.ceil(DECK_SLOTS / MAX_PER_RETAILER), // 5
  };
}
