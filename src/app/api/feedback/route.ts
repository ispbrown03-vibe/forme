import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import {
  dismissBetaFeedback,
  getTasteProfile,
  getUserBetaFeedback,
  saveBetaFeedback,
} from "@/lib/store";

const FeedbackSchema = z.union([
  z.object({
    action: z.literal("skip"),
  }),
  z.object({
    action: z.literal("submit").optional(),
    wouldBuy: z.enum(["yes", "maybe", "no"]),
    styleDetection: z.enum(["not_well", "somewhat_well", "very_well"]),
    wouldRecommend: z.enum(["yes", "maybe", "no"]),
    comments: z.string().trim().max(1000).optional(),
  }),
]);

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }
  const [feedback, taste] = await Promise.all([
    getUserBetaFeedback(user.id),
    getTasteProfile(user.id),
  ]);
  return NextResponse.json({
    ok: true,
    submitted: Boolean(feedback),
    dismissed: Boolean(feedback || taste.feedbackDismissedAt),
    feedback,
  });
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = FeedbackSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Please answer the three quick questions before submitting." },
      { status: 400 }
    );
  }

  if ("action" in parsed.data && parsed.data.action === "skip") {
    await dismissBetaFeedback(user.id);
    return NextResponse.json({ ok: true, skipped: true }, { status: 200 });
  }

  if (!("wouldBuy" in parsed.data)) {
    return NextResponse.json({ error: "Invalid feedback payload." }, { status: 400 });
  }

  const saved = await saveBetaFeedback({
    userId: user.id,
    wouldBuy: parsed.data.wouldBuy,
    styleDetection: parsed.data.styleDetection,
    wouldRecommend: parsed.data.wouldRecommend,
    comments: parsed.data.comments ?? "",
  });

  return NextResponse.json({ ok: true, feedback: saved }, { status: 201 });
}
