import { NextResponse } from "next/server";
import { z } from "zod";
import { hashPassword, issueSessionCookie } from "@/lib/auth";
import { createUser, findUserByEmail, recordAnalyticsEvent } from "@/lib/store";

const SignupSchema = z.object({
  name: z.string().trim().min(1, "Enter your name.").max(80),
  email: z.string().trim().email("Enter a valid email address."),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .max(128),
});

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
    const msg = err instanceof Error && err.message === "EMAIL_EXISTS"
      ? "An account with this email already exists. Try signing in instead."
      : "Could not create your account right now. Please try again.";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
