/**
 * Retailer-specific verified size-chart mappings.
 * ONLY includes retailers with an explicit, published storewide conversion chart
 * (leaves out retailers whose sizing varies by garment or lacks an explicit US numeric mapping).
 */

export interface SizeChartEntry {
  retailerSize: string; // canonical letter size stored in availableSizes (e.g. "XL")
  usNumeric: string[]; // exact US numeric sizes mapped by retailer's own chart
  rangeLabel: string; // human-readable label (e.g. "US 14–16")
}

export const RETAILER_SIZE_CHARTS: Record<string, SizeChartEntry[]> = {
  // Verified from https://nooworks.com/pages/size-chart
  nooworks: [
    { retailerSize: "XS", usNumeric: ["0", "2"], rangeLabel: "US 0–2" },
    { retailerSize: "S", usNumeric: ["2", "4"], rangeLabel: "US 2–4" },
    { retailerSize: "M", usNumeric: ["6", "8"], rangeLabel: "US 6–8" },
    { retailerSize: "L", usNumeric: ["10", "12"], rangeLabel: "US 10–12" },
    { retailerSize: "XL", usNumeric: ["14", "16"], rangeLabel: "US 14–16" },
    { retailerSize: "2X", usNumeric: ["18", "20"], rangeLabel: "US 18–20" },
    { retailerSize: "XXL", usNumeric: ["18", "20"], rangeLabel: "US 18–20" },
    { retailerSize: "3X", usNumeric: ["20", "22"], rangeLabel: "US 20–22" },
  ],
  // Verified from https://farmrio.com official size chart
  "farm rio": [
    { retailerSize: "XS", usNumeric: ["0", "2"], rangeLabel: "US 0–2" },
    { retailerSize: "S", usNumeric: ["4", "6"], rangeLabel: "US 4–6" },
    { retailerSize: "M", usNumeric: ["8", "10"], rangeLabel: "US 8–10" },
    { retailerSize: "L", usNumeric: ["12", "14"], rangeLabel: "US 12–14" },
    { retailerSize: "XL", usNumeric: ["16"], rangeLabel: "US 16" },
  ],
  // Verified from https://www.everlane.com women's size guide
  everlane: [
    { retailerSize: "XS", usNumeric: ["00", "0"], rangeLabel: "US 00–0" },
    { retailerSize: "S", usNumeric: ["2", "4"], rangeLabel: "US 2–4" },
    { retailerSize: "M", usNumeric: ["6", "8"], rangeLabel: "US 6–8" },
    { retailerSize: "L", usNumeric: ["10", "12"], rangeLabel: "US 10–12" },
    { retailerSize: "XL", usNumeric: ["14", "16"], rangeLabel: "US 14–16" },
    { retailerSize: "XXL", usNumeric: ["18", "20"], rangeLabel: "US 18–20" },
  ],
  // Verified from https://edikted.com size chart
  edikted: [
    { retailerSize: "XS", usNumeric: ["0", "2"], rangeLabel: "US 0–2" },
    { retailerSize: "S", usNumeric: ["4", "6"], rangeLabel: "US 4–6" },
    { retailerSize: "M", usNumeric: ["8", "10"], rangeLabel: "US 8–10" },
    { retailerSize: "L", usNumeric: ["12"], rangeLabel: "US 12" },
    { retailerSize: "XL", usNumeric: ["14"], rangeLabel: "US 14" },
    { retailerSize: "XXL", usNumeric: ["16"], rangeLabel: "US 16" },
  ],
  // Verified from https://fahertybrand.com women's size guide
  faherty: [
    { retailerSize: "XS", usNumeric: ["0", "2"], rangeLabel: "US 0–2" },
    { retailerSize: "S", usNumeric: ["4", "6"], rangeLabel: "US 4–6" },
    { retailerSize: "M", usNumeric: ["8", "10"], rangeLabel: "US 8–10" },
    { retailerSize: "L", usNumeric: ["12", "14"], rangeLabel: "US 12–14" },
    { retailerSize: "XL", usNumeric: ["16", "18"], rangeLabel: "US 16–18" },
  ],
};

export interface RetailerSizeMatch {
  matched: boolean;
  retailerSize: string;
  mappedRange?: string;
  badgeLabel: string;
}

export function resolveRetailerSizeMatch(
  product: { retailer?: string; availableSizes?: string[] },
  requestedSize?: string
): RetailerSizeMatch {
  const req = (requestedSize || "").trim().toUpperCase();
  if (!req) {
    return { matched: true, retailerSize: "", badgeLabel: "" };
  }

  const avail = Array.isArray(product.availableSizes)
    ? product.availableSizes.map((s) => s.trim().toUpperCase()).filter(Boolean)
    : [];
  if (avail.length === 0) {
    return { matched: false, retailerSize: "", badgeLabel: "" };
  }

  const availSet = new Set(avail);

  // 1. Exact direct match (retailer stocks that exact size token)
  if (availSet.has(req)) {
    return {
      matched: true,
      retailerSize: req,
      badgeLabel: `IN STOCK · ${req}`,
    };
  }

  // 2. Retailer-specific official size chart mapping (keeps actual retailer size visible)
  const retailerKey = (product.retailer || "").trim().toLowerCase();
  const chart = RETAILER_SIZE_CHARTS[retailerKey];
  if (chart) {
    for (const entry of chart) {
      if (entry.usNumeric.includes(req) && availSet.has(entry.retailerSize)) {
        return {
          matched: true,
          retailerSize: entry.retailerSize,
          mappedRange: entry.rangeLabel,
          badgeLabel: `${entry.retailerSize} IN STOCK · RETAILER MAPS TO ${entry.rangeLabel}`,
        };
      }
    }
  }

  return { matched: false, retailerSize: "", badgeLabel: "" };
}
