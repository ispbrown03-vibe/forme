import { NextResponse } from "next/server";
import { z } from "zod";
import { hashPassword, hashToken } from "@/lib/auth";
import { consumePasswordResetToken, updateUserPassword } from "@/lib/store";

const ResetSchema = z.object({
  token: z.string().min(10, "Reset link is missing or incomplete."),
  password: z
    .string()
    .min(8, "New password must be at least 8 characters.")
    .max(128),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = ResetSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid reset request." },
        { status: 400 }
      );
    }

    const result = await consumePasswordResetToken(hashToken(parsed.data.token));
    if (!result.ok) {
      return NextResponse.json(
        {
          error:
            result.reason === "expired"
              ? "This reset link has expired or was already used. Request a fresh link below."
              : "This reset link is not valid. Request a fresh link below.",
        },
        { status: 400 }
      );
    }

    await updateUserPassword(result.userId, hashPassword(parsed.data.password));
    return NextResponse.json({
      ok: true,
      message: "Your password has been updated. You can now sign in.",
    });
  } catch {
    return NextResponse.json(
      { error: "Could not reset password right now. Please try again." },
      { status: 500 }
    );
  }
}
