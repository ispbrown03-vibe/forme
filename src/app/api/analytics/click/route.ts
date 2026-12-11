import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { recordAnalyticsEvent } from "@/lib/store";

export async function POST() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  await recordAnalyticsEvent({ userId: user.id, eventName: "retailer_click" });
  return NextResponse.json({ ok: true });
}
