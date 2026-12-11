import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import {
  listSavedProducts,
  recordAnalyticsEvent,
  removeSavedProduct,
} from "@/lib/store";

const RemoveSavedSchema = z.object({
  productId: z.string().trim().min(1),
});

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Sign in to view your saved pieces." },
      { status: 401 }
    );
  }

  const items = await listSavedProducts(user.id);
  return NextResponse.json({
    user,
    items,
    count: items.length,
  });
}

export async function DELETE(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Sign in to manage your saved pieces." },
      { status: 401 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = RemoveSavedSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Missing productId to remove." },
      { status: 400 }
    );
  }

  const { removed } = await removeSavedProduct({
    userId: user.id,
    productId: parsed.data.productId,
  });
  if (removed) {
    await recordAnalyticsEvent({ userId: user.id, eventName: "saved_remove" });
  }
  const items = await listSavedProducts(user.id);

  return NextResponse.json({
    ok: true,
    removed,
    removedProductId: parsed.data.productId,
    items,
    count: items.length,
  });
}
