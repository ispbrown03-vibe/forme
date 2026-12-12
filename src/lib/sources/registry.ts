import type { NormalizedProduct, ProductSource, SearchParams } from "./types";

export interface SourceSearchSummary {
  products: NormalizedProduct[];
  succeededSources: string[];
  failedSources: string[];
  nextPageToken: string | null;
}

export class SourceRegistry {
  private sources: ProductSource[] = [];

  register(source: ProductSource | null | undefined): this {
    if (source) {
      this.sources.push(source);
    }
    return this;
  }

  listSources(): string[] {
    return this.sources.map((s) => s.name);
  }

  async searchAll(params: SearchParams): Promise<NormalizedProduct[]> {
    const summary = await this.searchAllWithMeta(params);
    return summary.products;
  }

  async searchAllWithMeta(params: SearchParams): Promise<SourceSearchSummary> {
    if (this.sources.length === 0) {
      return {
        products: [],
        succeededSources: [],
        failedSources: [],
        nextPageToken: null,
      };
    }

    const settled = await Promise.allSettled(
      this.sources.map((s) =>
        s.searchWithCursor
          ? s.searchWithCursor(params)
          : s.search(params).then((products) => ({ products, nextPageToken: null }))
      )
    );

    const out: NormalizedProduct[] = [];
    const succeededSources: string[] = [];
    const failedSources: string[] = [];
    let nextPageToken: string | null = null;

    settled.forEach((result, i) => {
      const sourceName = this.sources[i].name;
      if (result.status === "fulfilled") {
        succeededSources.push(sourceName);
        out.push(...result.value.products);
        if (result.value.nextPageToken) {
          nextPageToken = result.value.nextPageToken;
        }
      } else {
        // One dead or flaky source must never empty the deck.
        failedSources.push(sourceName);
        console.error(`[sources] ${sourceName} failed:`, result.reason);
      }
    });

    if (failedSources.length > 0) {
      console.warn(`[sources] degraded: ${failedSources.join(", ")}`);
    }

    return {
      products: dedupe(out),
      succeededSources,
      failedSources,
      nextPageToken,
    };
  }
}

function dedupe(items: NormalizedProduct[]): NormalizedProduct[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = `${item.retailer.toLowerCase()}:${item.retailerProductId}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
