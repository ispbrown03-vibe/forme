import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { listSavedProducts } from "@/lib/store";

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
