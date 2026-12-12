import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { isImageDisplayable } from "@/lib/products/image-permission";
import { rankUnseenProducts } from "@/lib/ranking";
import {
  getDailySwipeUsage,
  getProductById,
  getTasteProfile,
  listProducts,
  listUserSwipes,
  recordAnalyticsEvent,
  recordSwipeDecision,
} from "@/lib/store";

const PassReasonEnum = z.enum([
  "wrong_color",
  "wrong_category",
  "wrong_style",
  "wrong_fit",
  "too_expensive",
  "wrong_season",
  "not_for_me",
]);

const SwipeSchema = z.object({
  productId: z.string().min(1),
  decision: z.enum(["like", "pass"]),
  passReason: PassReasonEnum.optional(),
  passReasons: z.array(PassReasonEnum).max(5).optional(),
  clientRequestId: z.string().max(120).optional(),
});

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Sign in to save your swipes and preferences." },
      { status: 401 }
    );
  }

  try {
    const body = await request.json();
    const parsed = SwipeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid swipe payload." },
        { status: 400 }
      );
    }

    const product = await getProductById(parsed.data.productId);
    if (!product) {
      return NextResponse.json(
        { error: "Product not found in catalog." },
        { status: 404 }
      );
    }

    const { swipe, deduplicated } = await recordSwipeDecision({
      userId: user.id,
      productId: parsed.data.productId,
      decision: parsed.data.decision,
      passReason: parsed.data.passReason,
      passReasons: parsed.data.passReasons,
      clientRequestId: parsed.data.clientRequestId,
    });

    if (!deduplicated) {
      await recordAnalyticsEvent({
        userId: user.id,
        eventName: parsed.data.decision === "like" ? "swipe_like" : "swipe_pass",
      });
    }

    const [{ products, mode }, swipes, taste] = await Promise.all([
      listProducts({ activeOnly: true }),
      listUserSwipes(user.id),
      getTasteProfile(user.id),
    ]);

    const displayable = products.filter((p) =>
      isImageDisplayable(p.imagePermission, p.imageUrl)
    );
    const pool = displayable.length > 0 ? displayable : products;
    const effectiveSizes =
      Array.isArray(taste.clothingSizes) && taste.clothingSizes.length > 0
        ? taste.clothingSizes
        : taste.preferredSize
          ? [taste.preferredSize]
          : [];

    const deck = rankUnseenProducts({
      products: pool,
      swipes,
      boardTags: taste.boardTags,
      includeDresses: true,
      minBudgetCents: taste.minBudgetCents ?? null,
      maxBudgetCents: taste.maxBudgetCents,
      requiredSizes: effectiveSizes,
      shoeSize: taste.shoeSize || undefined,
      preferredStyles: taste.boardSummary.style,
      limit: 10,
    });

    const savedCount = swipes.filter((s) => s.decision === "like").length;
    const latest = swipes.length > 0 ? swipes[swipes.length - 1] : null;
    const dailyUsage = await getDailySwipeUsage(user.id);

    return NextResponse.json({
      swipe,
      deduplicated,
      mode,
      savedCount,
      swipedCount: swipes.length,
      totalCatalog: products.length,
      lastDecisionId: latest?.id ?? null,
      dailySwipesUsed: dailyUsage.dailySwipesUsed,
      dailySwipeLimit: dailyUsage.dailySwipeLimit,
      dailyResetAt: dailyUsage.dailyResetAt,
      deck,
    });
  } catch {
    return NextResponse.json(
      { error: "Could not save your swipe right now. Your card is still here—please retry." },
      { status: 500 }
    );
  }
}
