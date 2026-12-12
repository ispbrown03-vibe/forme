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

function generateFourDigitCode(): string {
  return String(crypto.randomInt(1000, 10000));
}

/**
 * Atomically verifies and consumes a single-use invite code (4-digit plaintext or hashed).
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
       SET used_at = NOW(), used_by_email = $3
       WHERE (code = $1 OR code_hash = $2)
         AND used_at IS NULL
         AND (expires_at IS NULL OR expires_at > NOW())
       RETURNING id`,
      [normalized, codeHash, cleanEmail]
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
 * Mints single-use 4-digit invite codes in Neon.
 * Returns the 4-digit codes so the operator can text them to friends.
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

  while (codes.length < safeCount) {
    const plaintext = generateFourDigitCode();
    const id = `inv_${crypto.randomUUID()}`;
    const codeHash = hashInviteCode(plaintext);

    const res = await pool.query(
      `INSERT INTO invites (id, code, code_hash, expires_at)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT DO NOTHING
       RETURNING code`,
      [id, plaintext, codeHash, expiresAt]
    );
    if ((res.rowCount ?? 0) > 0) {
      codes.push(plaintext);
    }
  }

  return codes;
}
