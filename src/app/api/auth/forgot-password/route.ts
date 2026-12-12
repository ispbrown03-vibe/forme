import { NextResponse } from "next/server";
import { z } from "zod";
import { generateRawToken, hashToken } from "@/lib/auth";
import { createPasswordResetToken, findUserByEmail } from "@/lib/store";

const ForgotSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
});

async function sendRecoveryEmailViaResend(to: string, resetUrl: string): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return false;
  const from = process.env.EMAIL_FROM || "DRESSVO <onboarding@resend.dev>";

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [to],
      subject: "Reset your DRESSVO password",
      text: `Reset your DRESSVO password using this single-use link (valid for 30 minutes):\n\n${resetUrl}\n\nIf you did not request this, you can safely ignore this email.`,
    }),
  });
  return res.ok;
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = ForgotSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Enter a valid email address." },
        { status: 400 }
      );
    }

    const user = await findUserByEmail(parsed.data.email);
    let localPreviewResetUrl: string | undefined;
    let emailDelivered = false;

    if (user) {
      const rawToken = generateRawToken();
      const tokenHash = hashToken(rawToken);
      const expiresAt = new Date(Date.now() + 1000 * 60 * 30);
      await createPasswordResetToken(user.id, tokenHash, expiresAt);

      const baseUrl =
        process.env.APP_URL ||
        new URL(request.url).origin ||
        "http://127.0.0.1:3000";
      const resetUrl = `${baseUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;

      if (process.env.RESEND_API_KEY) {
        emailDelivered = await sendRecoveryEmailViaResend(user.email, resetUrl);
      } else {
        localPreviewResetUrl = resetUrl;
      }
    }

    return NextResponse.json({
      ok: true,
      emailDelivered,
      message: process.env.RESEND_API_KEY
        ? "If an account exists for that email, we sent a single-use password reset link valid for 30 minutes."
        : "Local mode (no email provider configured): single-use recovery link is ready below (valid for 30 minutes).",
      localPreviewResetUrl,
    });
  } catch {
    return NextResponse.json(
      { error: "Could not start password recovery. Please try again." },
      { status: 500 }
    );
  }
}
