import type { AuthUser } from "./types";

const DEFAULT_ADMIN_EMAILS = ["isabella@ascendinnovation.io"];

export function getAdminEmails(): Set<string> {
  const raw = process.env.ADMIN_EMAILS || "";
  const parsed = raw
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return new Set(parsed.length > 0 ? parsed : DEFAULT_ADMIN_EMAILS);
}

export function isAdminUser(user: AuthUser | null): boolean {
  if (!user || !user.email) return false;
  return getAdminEmails().has(user.email.trim().toLowerCase());
}

/**
 * Identifies automated/QA test accounts so they are excluded from beta totals.
 */
export function isTestAccountEmail(email: string): boolean {
  const e = email.trim().toLowerCase();
  if (!e) return true;
  if (
    e.endsWith("@dressvo.test") ||
    e.endsWith("@dressvo-test.local") ||
    e.endsWith("@forme.test") ||
    e.endsWith("@forme-test.local") ||
    e.endsWith("@example.com") ||
    e.endsWith("@test.local")
  ) {
    return true;
  }
  if (e.startsWith("dressvotest+") || e.startsWith("formetest+") || e.startsWith("test+")) {
    return true;
  }
  return false;
}
