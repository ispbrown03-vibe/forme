import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { rankUnseenProducts } from "@/lib/ranking";
import {
  getTasteProfile,
  listProducts,
  listUserSwipes,
  undoLatestSwipe,
} from "@/lib/store";

const UndoSchema = z.object({
  expectedDecisionId: z.string().min(1).optional(),
});

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Sign in to manage your swipes." },
      { status: 401 }
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const parsed = UndoSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid undo request." }, { status: 400 });
    }

    const result = await undoLatestSwipe({
      userId: user.id,
      expectedDecisionId: parsed.data.expectedDecisionId,
    });

    if (!result.ok) {
      if (result.reason === "stale") {
        return NextResponse.json(
          {
            error:
              "A newer swipe was already recorded, so this older Undo was ignored to protect your latest choice.",
            reason: "stale",
            latestDecisionId: result.latestDecisionId,
          },
          { status: 409 }
        );
      }
      return NextResponse.json(
        { error: "There is no recent swipe to undo.", reason: "empty" },
        { status: 404 }
      );
    }

    const [{ products, mode }, swipes, taste] = await Promise.all([
      listProducts({ activeOnly: true }),
      listUserSwipes(user.id),
      getTasteProfile(user.id),
    ]);

    const deck = rankUnseenProducts({
      products,
      swipes,
      boardTags: taste.boardTags,
      maxBudgetCents: taste.maxBudgetCents,
      requiredSize: taste.preferredSize || undefined,
      preferredStyles: taste.boardSummary.style,
      limit: 10,
    });

    const undoneProduct = products.find((p) => p.id === result.undone.productId) ?? null;

    const savedCount = swipes.filter((s) => s.decision === "like").length;
    const latest = swipes.length > 0 ? swipes[swipes.length - 1] : null;

    return NextResponse.json({
      ok: true,
      undone: result.undone,
      undoneProduct,
      mode,
      savedCount,
      swipedCount: swipes.length,
      totalCatalog: products.length,
      lastDecisionId: latest?.id ?? null,
      deck,
    });
  } catch {
    return NextResponse.json(
      { error: "Could not undo right now. Please try again." },
      { status: 500 }
    );
  }
}
