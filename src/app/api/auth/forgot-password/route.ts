import { NextResponse } from "next/server";
import { z } from "zod";
import { generateRawToken, hashToken } from "@/lib/auth";
import { createPasswordResetToken, findUserByEmail } from "@/lib/store";

const ForgotSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
});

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

    if (user) {
      const rawToken = generateRawToken();
      const tokenHash = hashToken(rawToken);
      const expiresAt = new Date(Date.now() + 1000 * 60 * 30); // 30 minutes
      await createPasswordResetToken(user.id, tokenHash, expiresAt);

      const baseUrl =
        process.env.APP_URL ||
        new URL(request.url).origin ||
        "http://127.0.0.1:3000";
      const resetUrl = `${baseUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;

      // In local pilot mode without SMTP, expose the recovery URL cleanly for testing
      if (!process.env.SMTP_HOST) {
        localPreviewResetUrl = resetUrl;
      }
    }

    return NextResponse.json({
      ok: true,
      message:
        "If an account exists for that email, a single-use password reset link is ready (valid for 30 minutes).",
      localPreviewResetUrl,
    });
  } catch {
    return NextResponse.json(
      { error: "Could not start password recovery. Please try again." },
      { status: 500 }
    );
  }
}
