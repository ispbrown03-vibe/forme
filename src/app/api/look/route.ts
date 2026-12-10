import { NextResponse } from "next/server";
import { isModelKeyConfigured } from "@/lib/ai";
import { getCurrentUser } from "@/lib/auth";
import { rankUnseenProducts } from "@/lib/ranking";
import {
  getTasteProfile,
  isNeonConfigured,
  listProducts,
  listUserSwipes,
} from "@/lib/store";
import type { Product } from "@/lib/types";

interface TargetSlot {
  slot: string;
  category: string;
  preferredColor?: string;
  label: string;
}

const DEFAULT_OUTFIT_SLOTS: TargetSlot[] = [
  { slot: "top", category: "knitwear", preferredColor: "black", label: "Black / Dark Knit Top" },
  { slot: "bottom", category: "pants", preferredColor: "black", label: "Tailored Trousers / Pants" },
  { slot: "outerwear", category: "jackets", preferredColor: "black", label: "Structured Jacket or Coat" },
  { slot: "accessory", category: "bags", preferredColor: "black", label: "Leather Bag or Footwear" },
];

export async function POST(request: Request) {
  const buffers: Buffer[] = [];
  try {
    const contentType = request.headers.get("content-type") || "";
    let budgetCents = 30000; // $300 default
    let referenceName = "Uploaded outfit reference";
    let customSlots: TargetSlot[] = DEFAULT_OUTFIT_SLOTS;

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const rawBudget = Number(formData.get("budgetUsd") || 300);
      if (Number.isFinite(rawBudget) && rawBudget > 0) {
        budgetCents = Math.round(rawBudget * 100);
      }
      const file = formData.get("image");
      if (file instanceof File && file.size > 0) {
        if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
          return NextResponse.json(
            { error: "Upload a JPEG, PNG, or WebP outfit image." },
            { status: 400 }
          );
        }
        if (file.size > 5 * 1024 * 1024) {
          return NextResponse.json(
            { error: "Image exceeds the 5 MB limit." },
            { status: 400 }
          );
        }
        referenceName = file.name;
        buffers.push(Buffer.from(await file.arrayBuffer()));
      }
      const rawSlots = formData.get("slots");
      if (typeof rawSlots === "string" && rawSlots.trim()) {
        try {
          const parsed = JSON.parse(rawSlots);
          if (Array.isArray(parsed) && parsed.length > 0) {
            customSlots = parsed;
          }
        } catch {
          // keep default slots
        }
      }
    } else {
      const body = await request.json().catch(() => ({}));
      if (typeof body.budgetUsd === "number" && body.budgetUsd > 0) {
        budgetCents = Math.round(body.budgetUsd * 100);
      }
      if (typeof body.referenceName === "string" && body.referenceName.trim()) {
        referenceName = body.referenceName.trim();
      }
      if (Array.isArray(body.slots) && body.slots.length > 0) {
        customSlots = body.slots;
      }
    }

    const [user, catalog] = await Promise.all([
      getCurrentUser(),
      listProducts({ activeOnly: true }),
    ]);

    const swipes = user ? await listUserSwipes(user.id) : [];
    const taste = user ? await getTasteProfile(user.id) : null;

    // Rank entire catalog once using user's deterministic taste profile
    const rankedAll = rankUnseenProducts({
      products: catalog.products,
      swipes,
      boardTags: taste?.boardTags ?? {},
      includeSwipedForSearch: true,
    });

    // Greedy budget-respecting selection across requested outfit slots,
    // preferring multi-retailer diversity and strict total <= budgetCents.
    let remainingCents = budgetCents;
    const usedIds = new Set<string>();
    const usedRetailers = new Set<string>();

    const slotResults: Array<{
      slot: string;
      label: string;
      category: string;
      status: "matched-catalog" | "over-budget" | "missing-catalog";
      source: "catalog" | "none";
      product: Product | null;
      lowestCatalogPriceCents?: number;
      reason: string;
    }> = [];

    for (const target of customSlots) {
      const candidates = rankedAll.filter(
        (p) =>
          p.category.toLowerCase() === target.category.toLowerCase() &&
          !usedIds.has(p.id)
      );

      if (candidates.length === 0) {
        slotResults.push({
          slot: target.slot,
          label: target.label,
          category: target.category,
          status: "missing-catalog",
          source: "none",
          product: null,
          reason: `No active "${target.category}" items exist in the current catalog, and live retailer discovery is not wired up.`,
        });
        continue;
      }

      // Prefer candidates within remaining budget; among those, prefer a new retailer if we already have one
      const affordable = candidates.filter((p) => p.priceCents <= remainingCents);
      if (affordable.length === 0) {
        const cheapest = [...candidates].sort((a, b) => a.priceCents - b.priceCents)[0];
        slotResults.push({
          slot: target.slot,
          label: target.label,
          category: target.category,
          status: "over-budget",
          source: "none",
          product: null,
          lowestCatalogPriceCents: cheapest.priceCents,
          reason: `Lowest catalog match (${cheapest.brand} ${cheapest.name}) is $${(
            cheapest.priceCents / 100
          ).toFixed(0)}, which exceeds remaining $${(remainingCents / 100).toFixed(
            0
          )} budget. Live retailer discovery is not wired up.`,
        });
        continue;
      }

      const distinctRetailerPick =
        usedRetailers.size > 0
          ? affordable.find((p) => !usedRetailers.has(p.retailer.toLowerCase()))
          : undefined;
      const chosen = distinctRetailerPick ?? affordable[0];

      usedIds.add(chosen.id);
      usedRetailers.add(chosen.retailer.toLowerCase());
      remainingCents -= chosen.priceCents;

      slotResults.push({
        slot: target.slot,
        label: target.label,
        category: target.category,
        status: "matched-catalog",
        source: "catalog",
        product: chosen,
        reason: "Matched from existing catalog via preference ranking within budget.",
      });
    }

    const matchedPieces = slotResults.filter((s) => s.status === "matched-catalog");
    const combinedPriceCents = matchedPieces.reduce(
      (sum, s) => sum + (s.product?.priceCents ?? 0),
      0
    );
    const retailerCount = new Set(
      matchedPieces.map((s) => s.product?.retailer.toLowerCase()).filter(Boolean)
    ).size;

    const completeLookPassed =
      matchedPieces.length >= 3 &&
      retailerCount >= 2 &&
      combinedPriceCents <= budgetCents;

    return NextResponse.json({
      referenceName,
      budgetCents,
      combinedPriceCents,
      remainingCents,
      matchedCount: matchedPieces.length,
      requiredPieces: 3,
      retailerCount,
      completeLookPassed,
      runtime: {
        databaseMode: isNeonConfigured() ? "neon-postgres" : "local-store",
        catalogMode: catalog.mode,
        catalogSize: catalog.products.length,
        visionModelConfigured: isModelKeyConfigured(),
        liveRetailerDiscoveryWired: false,
      },
      slots: slotResults,
    });
  } catch {
    return NextResponse.json(
      { error: "Could not evaluate outfit look right now." },
      { status: 500 }
    );
  } finally {
    for (const buf of buffers) {
      buf.fill(0);
    }
  }
}
