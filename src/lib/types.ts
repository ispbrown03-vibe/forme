import type { ImagePermission } from "./products/image-permission";

export type DecisionType = "like" | "pass";

export type PassReason =
  | "wrong_color"
  | "wrong_category"
  | "wrong_style"
  | "wrong_fit"
  | "too_expensive"
  | "wrong_season"
  | "not_for_me";

export interface Product {
  id: string;
  retailer: string;
  retailerItemKey: string;
  canonicalUrl: string;
  brand: string;
  name: string;
  imageUrl: string;
  imagePermission?: ImagePermission;
  priceCents: number;
  currency: string;
  category: string;
  color: string;
  tags: string[];
  active: boolean;
  shipsToUs: boolean;
  shippingVerifiedAt?: string;
  priceCheckedAt: string;
  isDemo: boolean;
  lookLabel?: string;
  availableSizes?: string[];
  sizeVerifiedAt?: string;
  discoverySource?: "catalog" | "live_discovery";
  deliveryEstimateDays?: number | null;
}

export interface SwipeDecision {
  id: string;
  userId: string;
  productId: string;
  decision: DecisionType;
  passReason?: string | null;
  passReasons?: PassReason[];
  clientRequestId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface BoardTagSummary {
  style: string[];
  color: string[];
  category: string[];
  silhouette: string[];
}

export type StyleLean = "feminine" | "masculine" | "both" | "";
export type SeasonOption = "winter" | "spring" | "summer" | "fall" | "";

export interface TasteProfile {
  userId: string;
  styleLean: StyleLean;
  favoredBrands: string[];
  preferredSize: string;
  clothingSizes?: string[];
  shoeSize?: string;
  preferredSeason: SeasonOption;
  minBudgetCents?: number | null;
  maxBudgetCents: number | null;
  preferFastDelivery?: boolean;
  deliveryZip?: string;
  feedbackDismissedAt?: string | null;
  instagramLinks: string[];
  pinterestUrl: string;
  boardTags: Record<string, number>; // normalized tag -> 0..2
  boardSummary: BoardTagSummary;
  boardStatus: "none" | "skipped" | "analyzed";
  updatedAt: string;
}

export interface BetaFeedback {
  userId: string;
  wouldBuy: "yes" | "maybe" | "no";
  styleDetection: "not_well" | "somewhat_well" | "very_well";
  wouldRecommend: "yes" | "maybe" | "no";
  comments: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  createdAt: string;
}

export interface StylistFilters {
  rawQuery: string;
  occasion?: string;
  season?: SeasonOption;
  category?: string;
  color?: string;
  colors?: string[];
  maxPriceCents?: number;
  minPriceCents?: number;
  requiredSize?: string;
  currency?: string;
  tags?: string[];
  broadened?: boolean;
  source: "model" | "deterministic-fallback";
  warning?: string;
}
