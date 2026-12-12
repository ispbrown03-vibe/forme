import { NextResponse } from "next/server";
import { z } from "zod";
import { hashPassword, issueSessionCookie } from "@/lib/auth";
import { consumeInviteCode } from "@/lib/auth/invites";
import { createUser, findUserByEmail, recordAnalyticsEvent } from "@/lib/store";

const SignupSchema = z.object({
  inviteCode: z
    .string()
    .trim()
    .regex(/^\d{4}$/, "Enter your 4-digit invite code."),
  name: z.string().trim().min(1, "Enter your name.").max(80),
  email: z.string().trim().email("Enter a valid email address."),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .max(128),
});

function matchesExplicitEnvInvite(code: string): boolean {
  const raw = (process.env.BETA_INVITE_CODE || "").trim();
  if (!raw) return false;
  const normalized = code.trim().toUpperCase();
  return raw
    .split(",")
    .map((c) => c.trim().toUpperCase())
    .filter(Boolean)
    .includes(normalized);
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = SignupSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid sign-up details." },
        { status: 400 }
      );
    }

    const existing = await findUserByEmail(parsed.data.email);
    if (existing) {
      return NextResponse.json(
        { error: "An account with this email already exists. Try signing in instead." },
        { status: 409 }
      );
    }

    const consumed =
      (await consumeInviteCode(parsed.data.inviteCode, parsed.data.email)) ||
      matchesExplicitEnvInvite(parsed.data.inviteCode);

    if (!consumed) {
      return NextResponse.json(
        {
          error:
            "Invalid, expired, or already-used invite code. Request a single-use beta invite from DRESSVO.",
        },
        { status: 403 }
      );
    }

    const passwordHash = hashPassword(parsed.data.password);
    const user = await createUser({
      name: parsed.data.name,
      email: parsed.data.email,
      passwordHash,
    });

    await issueSessionCookie(user.id);
    await recordAnalyticsEvent({ userId: user.id, eventName: "signup" });
    return NextResponse.json({ user }, { status: 201 });
  } catch (err) {
    const msg =
      err instanceof Error && err.message === "EMAIL_EXISTS"
        ? "An account with this email already exists. Try signing in instead."
        : "Could not create your account right now. Please try again.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
