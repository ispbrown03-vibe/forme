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

export interface LookSlotCandidates {
  slot: string;
  label: string;
  category: string;
  candidates: Product[];
  lowestCatalogPriceCents?: number;
}

const DEFAULT_OUTFIT_SLOTS = [
  { slot: "top", category: "knitwear", label: "Knit Top" },
  { slot: "bottom", category: "pants", label: "Tailored Pants" },
  { slot: "outerwear", category: "jackets", label: "Structured Jacket" },
  { slot: "accessory", category: "bags", label: "Leather Bag" },
];

export async function POST(request: Request) {
  const buffers: Buffer[] = [];
  try {
    const contentType = request.headers.get("content-type") || "";
    let budgetCents = 30000;
    let referenceName = "Uploaded outfit reference";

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
    } else {
      const body = await request.json().catch(() => ({}));
      if (typeof body.budgetUsd === "number" && body.budgetUsd > 0) {
        budgetCents = Math.round(body.budgetUsd * 100);
      }
      if (typeof body.referenceName === "string" && body.referenceName.trim()) {
        referenceName = body.referenceName.trim();
      }
    }

    const [user, catalog] = await Promise.all([
      getCurrentUser(),
      listProducts({ activeOnly: true }),
    ]);

    const swipes = user ? await listUserSwipes(user.id) : [];
    const taste = user ? await getTasteProfile(user.id) : null;

    const rankedAll = rankUnseenProducts({
      products: catalog.products,
      swipes,
      boardTags: taste?.boardTags ?? {},
      includeSwipedForSearch: true,
    });

    const slots: LookSlotCandidates[] = DEFAULT_OUTFIT_SLOTS.map((target) => {
      const candidates = rankedAll.filter(
        (p) => p.category.toLowerCase() === target.category.toLowerCase()
      );
      const cheapest = candidates.length
        ? Math.min(...candidates.map((c) => c.priceCents))
        : undefined;
      return {
        slot: target.slot,
        label: target.label,
        category: target.category,
        candidates,
        lowestCatalogPriceCents: cheapest,
      };
    });

    return NextResponse.json({
      referenceName,
      budgetCents,
      slots,
      runtime: {
        databaseMode: isNeonConfigured() ? "neon-postgres" : "local-store",
        catalogMode: catalog.mode,
        catalogSize: catalog.products.length,
        visionModelConfigured: isModelKeyConfigured(),
        liveRetailerDiscoveryWired: false,
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Could not start Shop a Look right now." },
      { status: 500 }
    );
  } finally {
    for (const buf of buffers) {
      buf.fill(0);
    }
  }
}
