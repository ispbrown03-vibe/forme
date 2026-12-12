import type { ImagePermission } from "@/lib/products/image-permission";
import type { Product, SwipeDecision, TasteProfile } from "@/lib/types";

export type NormalizedProduct = {
  id: string; // namespaced: `${source}:${retailerId}` or deterministic prd_* id
  source: string; // "shopify" | "channel3" | ...
  retailer: string;
  retailerProductId: string;
  title: string;
  brand: string;
  priceCents: number;
  currency: string;
  category: string;
  color: string;
  tags: string[];
  sizes: string[];
  imageUrl: string | null;
  imagePermission: ImagePermission;
  productUrl: string;
  affiliateUrl: string | null;
  inStock: boolean;
  shipsToUs: boolean;
  lookLabel?: string;
};

export type SearchParams = {
  taste?: TasteProfile;
  swipes?: SwipeDecision[];
  existingProducts?: Product[];
  excludeIds?: Set<string>;
  batchOffset?: number;
  page?: number;
  pageToken?: string | null;
  queryOverride?: string;
  styleTags?: string[];
  sizes?: string[];
  maxPriceCents?: number | null;
  limit?: number;
};

export interface SourceSearchResult {
  products: NormalizedProduct[];
  nextPageToken?: string | null;
}

export interface ProductSource {
  readonly name: string;
  search(params: SearchParams): Promise<NormalizedProduct[]>;
  searchWithCursor?(params: SearchParams): Promise<SourceSearchResult>;
}
