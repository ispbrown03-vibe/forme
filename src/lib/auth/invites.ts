import crypto from "node:crypto";
import { getPgPool, isNeonConfigured } from "@/lib/store";

export function normalizeInviteCode(code: string): string {
  return code.trim().toUpperCase();
}

export function hashInviteCode(code: string): string {
  return crypto
    .createHash("sha256")
    .update(normalizeInviteCode(code))
    .digest("hex");
}

/**
 * Atomically verifies and consumes a single-use hashed invite code.
 * Returns true if the code existed, was unused, and was not expired.
 */
export async function consumeInviteCode(
  code: string,
  email: string
): Promise<boolean> {
  const normalized = normalizeInviteCode(code);
  if (!normalized) return false;

  const codeHash = hashInviteCode(normalized);
  const cleanEmail = email.trim().toLowerCase();

  if (isNeonConfigured()) {
    const pool = getPgPool();
    const res = await pool.query(
      `UPDATE invites
       SET used_at = NOW(), used_by_email = $2
       WHERE code_hash = $1
         AND used_at IS NULL
         AND (expires_at IS NULL OR expires_at > NOW())
       RETURNING id`,
      [codeHash, cleanEmail]
    );
    return (res.rowCount ?? 0) > 0;
  }

  // Local dev without Neon: check explicit BETA_INVITE_CODE env var if configured.
  const envCodes = (process.env.BETA_INVITE_CODE || "")
    .split(",")
    .map((c) => c.trim().toUpperCase())
    .filter(Boolean);
  return envCodes.includes(normalized);
}

/**
 * Mints single-use invite codes in Neon, storing only their SHA-256 hashes.
 * Returns the plaintext codes once so the operator can distribute them.
 */
export async function createInviteCodes(
  count: number,
  expiresInDays?: number
): Promise<string[]> {
  if (!isNeonConfigured()) {
    throw new Error("DATABASE_URL is required to create invite codes in Neon.");
  }

  const safeCount = Math.max(1, Math.min(100, Math.floor(count)));
  const expiresAt =
    typeof expiresInDays === "number" && expiresInDays > 0
      ? new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000).toISOString()
      : null;

  const pool = getPgPool();
  const codes: string[] = [];

  for (let i = 0; i < safeCount; i += 1) {
    const token = crypto.randomBytes(4).toString("hex").toUpperCase();
    const plaintext = `FORME-${token.slice(0, 4)}-${token.slice(4, 8)}`;
    const id = `inv_${crypto.randomUUID()}`;
    const codeHash = hashInviteCode(plaintext);

    await pool.query(
      `INSERT INTO invites (id, code_hash, expires_at)
       VALUES ($1, $2, $3)`,
      [id, codeHash, expiresAt]
    );
    codes.push(plaintext);
  }

  return codes;
}
