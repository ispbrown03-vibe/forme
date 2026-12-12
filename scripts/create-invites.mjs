#!/usr/bin/env node
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import pg from "pg";

const { Pool } = pg;

function loadEnvLocal() {
  const envPath = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

function hashInviteCode(code) {
  return crypto
    .createHash("sha256")
    .update(String(code).trim().toUpperCase())
    .digest("hex");
}

async function main() {
  loadEnvLocal();
  const count = Math.max(1, Math.min(100, Number(process.argv[2] || 5)));
  const expiresDaysArg = process.argv[3] ? Number(process.argv[3]) : null;
  const expiresAt =
    expiresDaysArg && Number.isFinite(expiresDaysArg) && expiresDaysArg > 0
      ? new Date(Date.now() + expiresDaysArg * 24 * 60 * 60 * 1000).toISOString()
      : null;

  if (!process.env.DATABASE_URL) {
    console.error("Error: DATABASE_URL is not set in environment or .env.local.");
    process.exit(1);
  }

  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_URL.includes("localhost")
      ? undefined
      : { rejectUnauthorized: false },
  });

  try {
    const codes = [];
    for (let i = 0; i < count; i += 1) {
      const token = crypto.randomBytes(4).toString("hex").toUpperCase();
      const plaintext = `FORME-${token.slice(0, 4)}-${token.slice(4, 8)}`;
      const id = `inv_${crypto.randomUUID()}`;
      const codeHash = hashInviteCode(plaintext);
      await pool.query(
        `INSERT INTO invites (id, code_hash, expires_at) VALUES ($1, $2, $3)`,
        [id, codeHash, expiresAt]
      );
      codes.push(plaintext);
    }

    console.log(
      `Created ${codes.length} single-use invite code(s) in Neon (only SHA-256 hashes stored):`
    );
    for (const c of codes) {
      console.log(`  ${c}`);
    }
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error("Failed to create invite codes:", err.message);
  process.exit(1);
});
