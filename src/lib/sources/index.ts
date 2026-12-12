import crypto from "node:crypto";
import type { Product } from "@/lib/types";
import { createChannel3Source } from "./channel3";
import { SourceRegistry } from "./registry";
import { createShopifySource } from "./shopify";
import type { NormalizedProduct } from "./types";

export function createDefaultSourceRegistry(): SourceRegistry {
  return new SourceRegistry()
    .register(createShopifySource())
    .register(createChannel3Source());
}

export function normalizedToProduct(item: NormalizedProduct): Product {
  const today = new Date().toISOString().slice(0, 10);
  const nowIso = new Date().toISOString();
  const dedupeKey = `${item.retailer.toLowerCase()}::${item.retailerProductId}`;
  const deterministicId = item.id.startsWith("prd_")
    ? item.id
    : `prd_${crypto.createHash("sha256").update(dedupeKey).digest("hex").slice(0, 16)}`;

  return {
    id: deterministicId,
    retailer: item.retailer,
    retailerItemKey: item.retailerProductId,
    canonicalUrl: item.affiliateUrl || item.productUrl,
    brand: item.brand,
    name: item.title,
    imageUrl: item.imageUrl ?? "",
    imagePermission: item.imagePermission,
    priceCents: item.priceCents,
    currency: item.currency || "USD",
    category: item.category,
    color: item.color,
    tags: item.tags,
    active: item.inStock,
    shipsToUs: item.shipsToUs,
    shippingVerifiedAt: today,
    priceCheckedAt: today,
    isDemo: false,
    lookLabel: item.lookLabel,
    availableSizes: item.sizes,
    sizeVerifiedAt: nowIso,
    discoverySource: "live_discovery",
  };
}
