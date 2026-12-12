import { runLiveProductDiscovery } from "@/lib/live-discovery";
import type { NormalizedProduct, ProductSource, SearchParams } from "./types";

export function createShopifySource(): ProductSource {
  return {
    name: "shopify",
    async search(params: SearchParams): Promise<NormalizedProduct[]> {
      if (!params.taste) return [];

      const liveResult = await runLiveProductDiscovery({
        taste: params.taste,
        swipes: params.swipes ?? [],
        existingProducts: params.existingProducts ?? [],
        excludeIds: params.excludeIds,
        batchOffset: params.batchOffset ?? 0,
      });

      const maxBudgetCents =
        params.maxPriceCents ?? params.taste?.maxBudgetCents ?? null;
      const minBudgetCents = params.taste?.minBudgetCents ?? null;

      return liveResult.discovered
        .filter((p) => {
          if (
            typeof maxBudgetCents === "number" &&
            maxBudgetCents > 0 &&
            p.priceCents > maxBudgetCents
          ) {
            return false;
          }
          if (
            typeof minBudgetCents === "number" &&
            minBudgetCents > 0 &&
            p.priceCents < minBudgetCents
          ) {
            return false;
          }
          return true;
        })
        .map((p): NormalizedProduct => ({
        id: p.id,
        source: "shopify",
        retailer: p.retailer,
        retailerProductId: p.retailerItemKey,
        title: p.name,
        brand: p.brand,
        priceCents: p.priceCents,
        currency: p.currency,
        category: p.category,
        color: p.color,
        tags: p.tags,
        sizes: p.availableSizes ?? [],
        imageUrl: p.imageUrl || null,
        // Public storefront JSON does not grant photo display rights.
        imagePermission: "none",
        productUrl: p.canonicalUrl,
        affiliateUrl: null,
        inStock: p.active,
        shipsToUs: p.shipsToUs,
        lookLabel: p.lookLabel,
      }));
    },
  };
}
