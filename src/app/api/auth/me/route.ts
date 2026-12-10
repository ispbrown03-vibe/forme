import { NextResponse } from "next/server";
import { getAuthProviderMode, getCurrentUser } from "@/lib/auth";
import { isModelKeyConfigured } from "@/lib/ai";
import { isNeonConfigured } from "@/lib/store";

export async function GET() {
  const user = await getCurrentUser();
  return NextResponse.json({
    user,
    runtime: {
      dbMode: isNeonConfigured() ? "neon-postgres" : "local-store",
      authMode: getAuthProviderMode(),
      modelConfigured: isModelKeyConfigured(),
    },
  });
}
