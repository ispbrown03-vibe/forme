import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { Pool } from "pg";
import { isTestAccountEmail } from "./admin";
import { LOOP01_FIXTURE_PRODUCTS } from "./fixtures";
import { normalizeImagePermission } from "./products/image-permission";
import type {
  AuthUser,
  BetaFeedback,
  BoardTagSummary,
  DecisionType,
  Product,
  SeasonOption,
  SwipeDecision,
  TasteProfile,
} from "./types";

interface StoredUser extends AuthUser {
  passwordHash: string;
}

interface StoredSession {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: string;
  createdAt: string;
}

interface StoredResetToken {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: string;
  usedAt?: string | null;
  createdAt: string;
}

interface StoredAnalyticsEvent {
  id: string;
  userId: string;
  eventName: string;
  eventDay: string;
  createdAt: string;
}

interface LocalDbSchema {
  users: StoredUser[];
  sessions: StoredSession[];
  resetTokens: StoredResetToken[];
  products: Product[];
  swipeDecisions: SwipeDecision[];
  tasteProfiles: Record<string, TasteProfile>;
  analyticsEvents?: StoredAnalyticsEvent[];
  betaFeedback?: Record<string, BetaFeedback>;
}

let pgPool: Pool | null = null;

export function isNeonConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0);
}

export function getPgPool(): Pool {
  if (!pgPool) {
    pgPool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: process.env.DATABASE_URL?.includes("localhost")
        ? undefined
        : { rejectUnauthorized: false },
    });
  }
  return pgPool;
}

function getLocalStorePath(): string {
  return (
    process.env.DRESSVO_LOCAL_STORE_PATH ||
    path.join(process.cwd(), "data", "local-dev-store.json")
  );
}

function readLocalDb(): LocalDbSchema {
  const filePath = getLocalStorePath();
  if (!fs.existsSync(filePath)) {
    const initial: LocalDbSchema = {
      users: [],
      sessions: [],
      resetTokens: [],
      products: [...LOOP01_FIXTURE_PRODUCTS],
      swipeDecisions: [],
      tasteProfiles: {},
    };
    writeLocalDb(initial);
    return initial;
  }
  const raw = fs.readFileSync(filePath, "utf8");
  const parsed = JSON.parse(raw) as LocalDbSchema;
  if (!Array.isArray(parsed.products) || parsed.products.length === 0) {
    parsed.products = [...LOOP01_FIXTURE_PRODUCTS];
  }
  return parsed;
}

function writeLocalDb(data: LocalDbSchema): void {
  const filePath = getLocalStorePath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), "utf8");
  fs.renameSync(tmpPath, filePath);
}

function mapProductRow(row: Record<string, unknown>): Product {
  return {
    id: String(row.id),
    retailer: String(row.retailer),
    retailerItemKey: String(row.retailer_item_key),
    canonicalUrl: String(row.canonical_url),
    brand: String(row.brand),
    name: String(row.name),
    imageUrl: String(row.image_url),
    imagePermission: normalizeImagePermission(row.image_permission),
    priceCents: Number(row.price_cents),
    currency: String(row.currency),
    category: String(row.category),
    color: String(row.color),
    tags: Array.isArray(row.tags) ? row.tags.map(String) : [],
    active: Boolean(row.active),
    shipsToUs: Boolean(row.ships_to_us),
    shippingVerifiedAt: row.shipping_verified_at
      ? String(row.shipping_verified_at).slice(0, 10)
      : undefined,
    priceCheckedAt: String(row.price_checked_at).slice(0, 10),
    isDemo: Boolean(row.is_demo),
    lookLabel: row.look_label ? String(row.look_label) : undefined,
    availableSizes: Array.isArray(row.available_sizes)
      ? row.available_sizes.map(String)
      : undefined,
    sizeVerifiedAt: row.size_verified_at
      ? new Date(String(row.size_verified_at)).toISOString()
      : undefined,
    discoverySource:
      row.discovery_source === "live_discovery" ? "live_discovery" : "catalog",
    deliveryEstimateDays:
      typeof row.delivery_estimate_days === "number"
        ? row.delivery_estimate_days
        : null,
  };
}

// ---------------------------------------------------------------------------
// Users, Sessions, Password Recovery
// ---------------------------------------------------------------------------

export async function createUser(params: {
  email: string;
  name: string;
  passwordHash: string;
}): Promise<AuthUser> {
  const email = params.email.trim().toLowerCase();
  const id = `usr_${crypto.randomUUID()}`;
  const createdAt = new Date().toISOString();

  if (isNeonConfigured()) {
    const pool = getPgPool();
    const res = await pool.query(
      `INSERT INTO users (id, email, name, password_hash, created_at)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, email, name, created_at`,
      [id, email, params.name.trim(), params.passwordHash, createdAt]
    );
    const r = res.rows[0];
    return {
      id: r.id,
      email: r.email,
      name: r.name,
      createdAt: new Date(r.created_at).toISOString(),
    };
  }

  const db = readLocalDb();
  if (db.users.some((u) => u.email === email)) {
    throw new Error("EMAIL_EXISTS");
  }
  const user: StoredUser = {
    id,
    email,
    name: params.name.trim(),
    passwordHash: params.passwordHash,
    createdAt,
  };
  db.users.push(user);
  writeLocalDb(db);
  return { id: user.id, email: user.email, name: user.name, createdAt: user.createdAt };
}

export async function findUserByEmail(email: string): Promise<StoredUser | null> {
  const normalized = email.trim().toLowerCase();
  if (isNeonConfigured()) {
    const pool = getPgPool();
    const res = await pool.query(
      `SELECT id, email, name, password_hash, created_at FROM users WHERE email = $1`,
      [normalized]
    );
    if (res.rowCount === 0) return null;
    const r = res.rows[0];
    return {
      id: r.id,
      email: r.email,
      name: r.name,
      passwordHash: r.password_hash,
      createdAt: new Date(r.created_at).toISOString(),
    };
  }

  const db = readLocalDb();
  return db.users.find((u) => u.email === normalized) ?? null;
}

export async function findUserById(id: string): Promise<AuthUser | null> {
  if (isNeonConfigured()) {
    const pool = getPgPool();
    const res = await pool.query(
      `SELECT id, email, name, created_at FROM users WHERE id = $1`,
      [id]
    );
    if (res.rowCount === 0) return null;
    const r = res.rows[0];
    return {
      id: r.id,
      email: r.email,
      name: r.name,
      createdAt: new Date(r.created_at).toISOString(),
    };
  }
  const db = readLocalDb();
  const u = db.users.find((x) => x.id === id);
  return u ? { id: u.id, email: u.email, name: u.name, createdAt: u.createdAt } : null;
}

export async function updateUserPassword(userId: string, passwordHash: string): Promise<void> {
  if (isNeonConfigured()) {
    const pool = getPgPool();
    await pool.query(`UPDATE users SET password_hash = $1 WHERE id = $2`, [
      passwordHash,
      userId,
    ]);
    return;
  }
  const db = readLocalDb();
  const u = db.users.find((x) => x.id === userId);
  if (u) {
    u.passwordHash = passwordHash;
    writeLocalDb(db);
  }
}

export async function updateUserName(userId: string, name: string): Promise<void> {
  const clean = name.trim();
  if (!clean) return;
  if (isNeonConfigured()) {
    const pool = getPgPool();
    await pool.query(`UPDATE users SET name = $1 WHERE id = $2`, [clean, userId]);
    return;
  }
  const db = readLocalDb();
  const u = db.users.find((x) => x.id === userId);
  if (u) {
    u.name = clean;
    writeLocalDb(db);
  }
}

export async function createSession(
  userId: string,
  tokenHash: string,
  expiresAt: Date
): Promise<void> {
  const id = `ses_${crypto.randomUUID()}`;
  const createdAt = new Date().toISOString();
  if (isNeonConfigured()) {
    const pool = getPgPool();
    await pool.query(
      `INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at)
       VALUES ($1, $2, $3, $4, $5)`,
      [id, userId, tokenHash, expiresAt.toISOString(), createdAt]
    );
    return;
  }
  const db = readLocalDb();
  db.sessions.push({
    id,
    userId,
    tokenHash,
    expiresAt: expiresAt.toISOString(),
    createdAt,
  });
  writeLocalDb(db);
}

export async function findSessionUserByTokenHash(
  tokenHash: string
): Promise<AuthUser | null> {
  const now = new Date();
  if (isNeonConfigured()) {
    const pool = getPgPool();
    const res = await pool.query(
      `SELECT u.id, u.email, u.name, u.created_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = $1 AND s.expires_at > NOW()`,
      [tokenHash]
    );
    if (res.rowCount === 0) return null;
    const r = res.rows[0];
    return {
      id: r.id,
      email: r.email,
      name: r.name,
      createdAt: new Date(r.created_at).toISOString(),
    };
  }
  const db = readLocalDb();
  const ses = db.sessions.find(
    (s) => s.tokenHash === tokenHash && new Date(s.expiresAt) > now
  );
  if (!ses) return null;
  const u = db.users.find((x) => x.id === ses.userId);
  return u ? { id: u.id, email: u.email, name: u.name, createdAt: u.createdAt } : null;
}

export async function deleteSessionByTokenHash(tokenHash: string): Promise<void> {
  if (isNeonConfigured()) {
    const pool = getPgPool();
    await pool.query(`DELETE FROM sessions WHERE token_hash = $1`, [tokenHash]);
    return;
  }
  const db = readLocalDb();
  db.sessions = db.sessions.filter((s) => s.tokenHash !== tokenHash);
  writeLocalDb(db);
}

export async function createPasswordResetToken(
  userId: string,
  tokenHash: string,
  expiresAt: Date
): Promise<void> {
  const id = `rst_${crypto.randomUUID()}`;
  const createdAt = new Date().toISOString();
  if (isNeonConfigured()) {
    const pool = getPgPool();
    await pool.query(
      `INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at, created_at)
       VALUES ($1, $2, $3, $4, $5)`,
      [id, userId, tokenHash, expiresAt.toISOString(), createdAt]
    );
    return;
  }
  const db = readLocalDb();
  db.resetTokens.push({
    id,
    userId,
    tokenHash,
    expiresAt: expiresAt.toISOString(),
    usedAt: null,
    createdAt,
  });
  writeLocalDb(db);
}

export async function consumePasswordResetToken(
  tokenHash: string
): Promise<{ ok: true; userId: string } | { ok: false; reason: "invalid" | "expired" }> {
  const now = new Date();
  if (isNeonConfigured()) {
    const pool = getPgPool();
    const res = await pool.query(
      `SELECT id, user_id, expires_at, used_at FROM password_reset_tokens WHERE token_hash = $1`,
      [tokenHash]
    );
    if (res.rowCount === 0) return { ok: false, reason: "invalid" };
    const r = res.rows[0];
    if (r.used_at || new Date(r.expires_at) <= now) {
      return { ok: false, reason: "expired" };
    }
    await pool.query(
      `UPDATE password_reset_tokens SET used_at = NOW() WHERE id = $1`,
      [r.id]
    );
    return { ok: true, userId: r.user_id };
  }

  const db = readLocalDb();
  const tok = db.resetTokens.find((t) => t.tokenHash === tokenHash);
  if (!tok) return { ok: false, reason: "invalid" };
  if (tok.usedAt || new Date(tok.expiresAt) <= now) {
    return { ok: false, reason: "expired" };
  }
  tok.usedAt = now.toISOString();
  writeLocalDb(db);
  return { ok: true, userId: tok.userId };
}

// ---------------------------------------------------------------------------
// Products Catalog
// ---------------------------------------------------------------------------

export async function listProducts(options?: {
  includeDemo?: boolean;
  activeOnly?: boolean;
  usShippingOnly?: boolean;
}): Promise<{ products: Product[]; mode: "live-catalog" | "fixtures" }> {
  const activeOnly = options?.activeOnly ?? true;
  const usShippingOnly = options?.usShippingOnly ?? true;
  let all: Product[];

  if (isNeonConfigured()) {
    const pool = getPgPool();
    const clauses: string[] = [];
    if (activeOnly) clauses.push("active = TRUE");
    if (usShippingOnly) clauses.push("ships_to_us = TRUE");
    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
    const res = await pool.query(
      `SELECT * FROM products ${whereSql} ORDER BY created_at ASC, id ASC`
    );
    all = res.rows.map(mapProductRow);
  } else {
    const db = readLocalDb();
    all = db.products.filter((p) => {
      if (activeOnly && !p.active) return false;
      if (usShippingOnly && p.shipsToUs !== true) return false;
      return true;
    });
  }

  const nonDemo = all.filter((p) => !p.isDemo);
  if (nonDemo.length > 0 && !options?.includeDemo) {
    return { products: nonDemo, mode: "live-catalog" };
  }
  if (all.length > 0) {
    return { products: all, mode: nonDemo.length > 0 ? "live-catalog" : "fixtures" };
  }
  return { products: [...LOOP01_FIXTURE_PRODUCTS], mode: "fixtures" };
}

export async function getProductById(id: string): Promise<Product | null> {
  if (isNeonConfigured()) {
    const pool = getPgPool();
    const res = await pool.query(`SELECT * FROM products WHERE id = $1`, [id]);
    if (res.rowCount === 0) return null;
    return mapProductRow(res.rows[0]);
  }
  const db = readLocalDb();
  return (
    db.products.find((p) => p.id === id) ??
    LOOP01_FIXTURE_PRODUCTS.find((p) => p.id === id) ??
    null
  );
}

export async function upsertCatalogProductsTransactionally(
  items: Product[]
): Promise<{ inserted: number; updated: number; totalNonDemo: number }> {
  if (isNeonConfigured()) {
    const pool = getPgPool();
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      let inserted = 0;
      let updated = 0;
      for (const item of items) {
        const res = await client.query(
          `INSERT INTO products (
             id, retailer, retailer_item_key, canonical_url, brand, name, image_url, image_permission,
             price_cents, currency, category, color, tags, active, price_checked_at, is_demo, look_label
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14,$15,$16,$17)
           ON CONFLICT (retailer, retailer_item_key) DO UPDATE SET
             canonical_url = EXCLUDED.canonical_url,
             brand = EXCLUDED.brand,
             name = EXCLUDED.name,
             image_url = EXCLUDED.image_url,
             image_permission = EXCLUDED.image_permission,
             price_cents = EXCLUDED.price_cents,
             currency = EXCLUDED.currency,
             category = EXCLUDED.category,
             color = EXCLUDED.color,
             tags = EXCLUDED.tags,
             active = EXCLUDED.active,
             price_checked_at = EXCLUDED.price_checked_at,
             is_demo = EXCLUDED.is_demo,
             look_label = EXCLUDED.look_label,
             updated_at = NOW()
           RETURNING (xmax = 0) AS was_inserted`,
          [
            item.id,
            item.retailer,
            item.retailerItemKey,
            item.canonicalUrl,
            item.brand,
            item.name,
            item.imageUrl,
            normalizeImagePermission(item.imagePermission),
            item.priceCents,
            item.currency,
            item.category,
            item.color,
            JSON.stringify(item.tags),
            item.active,
            item.priceCheckedAt,
            item.isDemo,
            item.lookLabel ?? null,
          ]
        );
        if (res.rows[0]?.was_inserted) inserted += 1;
        else updated += 1;
      }
      const countRes = await client.query(
        `SELECT COUNT(*)::int AS cnt FROM products WHERE is_demo = FALSE`
      );
      await client.query("COMMIT");
      return { inserted, updated, totalNonDemo: countRes.rows[0].cnt };
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  const db = readLocalDb();
  const nextProducts = [...db.products];
  let inserted = 0;
  let updated = 0;

  for (const item of items) {
    const idx = nextProducts.findIndex(
      (p) =>
        p.retailer.toLowerCase() === item.retailer.toLowerCase() &&
        p.retailerItemKey === item.retailerItemKey
    );
    if (idx >= 0) {
      nextProducts[idx] = { ...item, id: nextProducts[idx].id };
      updated += 1;
    } else {
      nextProducts.push(item);
      inserted += 1;
    }
  }

  db.products = nextProducts;
  writeLocalDb(db);
  return {
    inserted,
    updated,
    totalNonDemo: db.products.filter((p) => !p.isDemo).length,
  };
}

/**
 * Upserts live-discovered & verified US-shipping products into Neon (or local store),
 * preserving existing IDs on conflict so saved/swipe references never break.
 */
export async function upsertDiscoveredProducts(
  items: Product[]
): Promise<Product[]> {
  if (items.length === 0) return [];
  const nowIso = new Date().toISOString();
  const today = nowIso.slice(0, 10);

  if (isNeonConfigured()) {
    const pool = getPgPool();
    const saved: Product[] = [];
    for (const item of items) {
      const res = await pool.query(
        `INSERT INTO products (
           id, retailer, retailer_item_key, canonical_url, brand, name, image_url, image_permission,
           price_cents, currency, category, color, tags, active,
           ships_to_us, shipping_verified_at, price_checked_at, is_demo, look_label,
           available_sizes, size_verified_at, discovery_source
         ) VALUES (
           $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb,$14,
           $15,$16,$17,$18,$19,$20::text[],$21,$22
         )
         ON CONFLICT (retailer, retailer_item_key) DO UPDATE SET
           canonical_url = EXCLUDED.canonical_url,
           brand = EXCLUDED.brand,
           name = EXCLUDED.name,
           image_url = EXCLUDED.image_url,
           image_permission = CASE
             WHEN EXCLUDED.image_permission <> 'none' THEN EXCLUDED.image_permission
             ELSE products.image_permission
           END,
           price_cents = EXCLUDED.price_cents,
           currency = EXCLUDED.currency,
           category = EXCLUDED.category,
           color = EXCLUDED.color,
           tags = EXCLUDED.tags,
           active = EXCLUDED.active,
           ships_to_us = EXCLUDED.ships_to_us,
           shipping_verified_at = EXCLUDED.shipping_verified_at,
           price_checked_at = EXCLUDED.price_checked_at,
           available_sizes = EXCLUDED.available_sizes,
           size_verified_at = EXCLUDED.size_verified_at,
           discovery_source = CASE
             WHEN products.discovery_source = 'catalog' THEN 'catalog'
             ELSE EXCLUDED.discovery_source
           END,
           updated_at = NOW()
         RETURNING *`,
        [
          item.id,
          item.retailer,
          item.retailerItemKey,
          item.canonicalUrl,
          item.brand,
          item.name,
          item.imageUrl,
          normalizeImagePermission(item.imagePermission),
          item.priceCents,
          item.currency,
          item.category,
          item.color,
          JSON.stringify(item.tags),
          item.active,
          item.shipsToUs,
          item.shippingVerifiedAt ?? today,
          item.priceCheckedAt ?? today,
          false,
          item.lookLabel ?? null,
          item.availableSizes ?? [],
          item.sizeVerifiedAt ?? nowIso,
          item.discoverySource ?? "live_discovery",
        ]
      );
      if (res.rows[0]) {
        saved.push(mapProductRow(res.rows[0]));
      }
    }
    return saved;
  }

  const db = readLocalDb();
  const nextProducts = [...db.products];
  const saved: Product[] = [];
  for (const item of items) {
    const idx = nextProducts.findIndex(
      (p) =>
        p.retailer.toLowerCase() === item.retailer.toLowerCase() &&
        p.retailerItemKey === item.retailerItemKey
    );
    if (idx >= 0) {
      const merged: Product = {
        ...nextProducts[idx],
        ...item,
        id: nextProducts[idx].id,
        discoverySource:
          nextProducts[idx].discoverySource === "catalog"
            ? "catalog"
            : item.discoverySource ?? "live_discovery",
      };
      nextProducts[idx] = merged;
      saved.push(merged);
    } else {
      nextProducts.push(item);
      saved.push(item);
    }
  }
  db.products = nextProducts;
  writeLocalDb(db);
  return saved;
}

export async function updateProductVerification(
  updates: Array<{
    id: string;
    priceCents?: number;
    availableSizes: string[];
    sizeVerifiedAt: string;
    active?: boolean;
  }>
): Promise<void> {
  if (updates.length === 0) return;

  if (isNeonConfigured()) {
    const pool = getPgPool();
    for (const u of updates) {
      await pool.query(
        `UPDATE products
         SET available_sizes = $2::text[],
             size_verified_at = $3,
             price_cents = COALESCE($4, price_cents),
             price_checked_at = CURRENT_DATE,
             active = COALESCE($5, active),
             updated_at = NOW()
         WHERE id = $1`,
        [u.id, u.availableSizes, u.sizeVerifiedAt, u.priceCents ?? null, u.active ?? null]
      );
    }
    return;
  }

  const db = readLocalDb();
  const byId = new Map(updates.map((u) => [u.id, u]));
  db.products = db.products.map((p) => {
    const u = byId.get(p.id);
    if (!u) return p;
    return {
      ...p,
      availableSizes: u.availableSizes,
      sizeVerifiedAt: u.sizeVerifiedAt,
      priceCents: u.priceCents ?? p.priceCents,
      active: u.active ?? p.active,
    };
  });
  writeLocalDb(db);
}

// ---------------------------------------------------------------------------
// Swipe Decisions & Saved
// ---------------------------------------------------------------------------

const VALID_PASS_REASONS = new Set([
  "wrong_color",
  "wrong_category",
  "wrong_style",
  "wrong_fit",
  "too_expensive",
  "wrong_season",
  "not_for_me",
]);

export const DAILY_SWIPE_LIMIT = 20;

export async function getDailySwipeUsage(userId: string): Promise<{
  dailySwipesUsed: number;
  dailySwipeLimit: number;
  dailyResetAt: string | null;
}> {
  const cutoffMs = Date.now() - 24 * 60 * 60 * 1000;
  const swipes = await listUserSwipes(userId);
  const recent = swipes.filter((s) => {
    const t = Date.parse(s.createdAt);
    return Number.isFinite(t) && t >= cutoffMs;
  });
  const dailySwipesUsed = recent.length;
  const oldestRecent = recent.length > 0 ? recent[0] : null;
  const dailyResetAt =
    dailySwipesUsed >= DAILY_SWIPE_LIMIT && oldestRecent
      ? new Date(Date.parse(oldestRecent.createdAt) + 24 * 60 * 60 * 1000).toISOString()
      : null;
  return {
    dailySwipesUsed,
    dailySwipeLimit: DAILY_SWIPE_LIMIT,
    dailyResetAt,
  };
}

function parsePassReasons(raw: unknown): SwipeDecision["passReasons"] {
  if (Array.isArray(raw)) {
    return raw
      .map((s) => String(s).trim())
      .filter((s) => VALID_PASS_REASONS.has(s)) as SwipeDecision["passReasons"];
  }
  if (typeof raw === "string" && raw.trim()) {
    return raw
      .split(",")
      .map((s) => s.trim())
      .filter((s) => VALID_PASS_REASONS.has(s)) as SwipeDecision["passReasons"];
  }
  return [];
}

export async function listUserSwipes(userId: string): Promise<SwipeDecision[]> {
  if (isNeonConfigured()) {
    const pool = getPgPool();
    const res = await pool.query(
      `SELECT id, user_id, product_id, decision, pass_reason, client_request_id, created_at, updated_at
       FROM swipe_decisions
       WHERE user_id = $1
       ORDER BY created_at ASC, id ASC`,
      [userId]
    );
    return res.rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      productId: r.product_id,
      decision: r.decision as DecisionType,
      passReason: r.pass_reason ? String(r.pass_reason) : null,
      passReasons: parsePassReasons(r.pass_reason),
      clientRequestId: r.client_request_id ?? undefined,
      createdAt: new Date(r.created_at).toISOString(),
      updatedAt: new Date(r.updated_at).toISOString(),
    }));
  }

  const db = readLocalDb();
  return db.swipeDecisions
    .filter((s) => s.userId === userId)
    .map((s) => ({
      ...s,
      passReasons: s.passReasons ?? parsePassReasons(s.passReason),
    }))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function recordSwipeDecision(params: {
  userId: string;
  productId: string;
  decision: DecisionType;
  passReason?: string | null;
  passReasons?: SwipeDecision["passReasons"];
  clientRequestId?: string;
}): Promise<{ swipe: SwipeDecision; deduplicated: boolean }> {
  const now = new Date().toISOString();
  const normalizedReasons =
    params.decision === "pass"
      ? parsePassReasons(
          params.passReasons && params.passReasons.length > 0
            ? params.passReasons
            : params.passReason
        )
      : [];
  const passReason =
    params.decision === "pass" && normalizedReasons && normalizedReasons.length > 0
      ? normalizedReasons.join(",")
      : null;

  if (isNeonConfigured()) {
    const pool = getPgPool();

    const syncLikedItems = async (decision: DecisionType) => {
      if (decision === "like") {
        await pool.query(
          `INSERT INTO liked_items (id, user_id, product_id, created_at)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (user_id, product_id) DO NOTHING`,
          [`lik_${crypto.randomUUID()}`, params.userId, params.productId, now]
        );
      } else {
        await pool.query(
          `DELETE FROM liked_items WHERE user_id = $1 AND product_id = $2`,
          [params.userId, params.productId]
        );
      }
    };

    const existing = await pool.query(
      `SELECT id, user_id, product_id, decision, pass_reason, client_request_id, created_at, updated_at
       FROM swipe_decisions
       WHERE user_id = $1 AND product_id = $2`,
      [params.userId, params.productId]
    );
    if (existing.rowCount && existing.rowCount > 0) {
      const row = existing.rows[0];
      if (row.decision === params.decision && (row.pass_reason ?? null) === passReason) {
        await syncLikedItems(params.decision);
        return {
          deduplicated: true,
          swipe: {
            id: row.id,
            userId: row.user_id,
            productId: row.product_id,
            decision: row.decision as DecisionType,
            passReason: (row.pass_reason as SwipeDecision["passReason"]) ?? null,
            clientRequestId: row.client_request_id ?? undefined,
            createdAt: new Date(row.created_at).toISOString(),
            updatedAt: new Date(row.updated_at).toISOString(),
          },
        };
      }
      const updated = await pool.query(
        `UPDATE swipe_decisions
         SET decision = $1, pass_reason = $2, client_request_id = $3, updated_at = NOW()
         WHERE id = $4
         RETURNING id, user_id, product_id, decision, pass_reason, client_request_id, created_at, updated_at`,
        [params.decision, passReason, params.clientRequestId ?? null, row.id]
      );
      await syncLikedItems(params.decision);
      const r = updated.rows[0];
      return {
        deduplicated: false,
        swipe: {
          id: r.id,
          userId: r.user_id,
          productId: r.product_id,
          decision: r.decision as DecisionType,
          passReason: (r.pass_reason as SwipeDecision["passReason"]) ?? null,
          clientRequestId: r.client_request_id ?? undefined,
          createdAt: new Date(r.created_at).toISOString(),
          updatedAt: new Date(r.updated_at).toISOString(),
        },
      };
    }

    const id = `swp_${crypto.randomUUID()}`;
    const inserted = await pool.query(
      `INSERT INTO swipe_decisions (id, user_id, product_id, decision, pass_reason, client_request_id, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $7)
       RETURNING id, user_id, product_id, decision, pass_reason, client_request_id, created_at, updated_at`,
      [id, params.userId, params.productId, params.decision, passReason, params.clientRequestId ?? null, now]
    );
    await syncLikedItems(params.decision);
    const r = inserted.rows[0];
    return {
      deduplicated: false,
      swipe: {
        id: r.id,
        userId: r.user_id,
        productId: r.product_id,
        decision: r.decision as DecisionType,
        passReason: (r.pass_reason as SwipeDecision["passReason"]) ?? null,
        clientRequestId: r.client_request_id ?? undefined,
        createdAt: new Date(r.created_at).toISOString(),
        updatedAt: new Date(r.updated_at).toISOString(),
      },
    };
  }

  const db = readLocalDb();
  const existing = db.swipeDecisions.find(
    (s) => s.userId === params.userId && s.productId === params.productId
  );
  if (existing) {
    if (existing.decision === params.decision && (existing.passReason ?? null) === passReason) {
      return { swipe: existing, deduplicated: true };
    }
    existing.decision = params.decision;
    existing.passReason = passReason;
    existing.clientRequestId = params.clientRequestId;
    existing.updatedAt = now;
    writeLocalDb(db);
    return { swipe: existing, deduplicated: false };
  }

  const swipe: SwipeDecision = {
    id: `swp_${crypto.randomUUID()}`,
    userId: params.userId,
    productId: params.productId,
    decision: params.decision,
    passReason,
    clientRequestId: params.clientRequestId,
    createdAt: now,
    updatedAt: now,
  };
  db.swipeDecisions.push(swipe);
  writeLocalDb(db);
  return { swipe, deduplicated: false };
}

/**
 * Stale-safe Undo:
 * Only removes the user's latest confirmed swipe if expectedDecisionId matches it.
 */
export async function undoLatestSwipe(params: {
  userId: string;
  expectedDecisionId?: string;
}): Promise<
  | { ok: true; undone: SwipeDecision }
  | { ok: false; reason: "empty" | "stale"; latestDecisionId?: string }
> {
  if (isNeonConfigured()) {
    const pool = getPgPool();
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const latestRes = await client.query(
        `SELECT id, user_id, product_id, decision, client_request_id, created_at, updated_at
         FROM swipe_decisions
         WHERE user_id = $1
         ORDER BY created_at DESC, id DESC
         LIMIT 1
         FOR UPDATE`,
        [params.userId]
      );
      if (latestRes.rowCount === 0) {
        await client.query("ROLLBACK");
        return { ok: false, reason: "empty" };
      }
      const latest = latestRes.rows[0];
      if (params.expectedDecisionId && latest.id !== params.expectedDecisionId) {
        await client.query("ROLLBACK");
        return { ok: false, reason: "stale", latestDecisionId: latest.id };
      }
      await client.query(`DELETE FROM swipe_decisions WHERE id = $1`, [latest.id]);
      if (latest.decision === "like") {
        await client.query(
          `DELETE FROM liked_items WHERE user_id = $1 AND product_id = $2`,
          [params.userId, latest.product_id]
        );
      }
      await client.query("COMMIT");
      return {
        ok: true,
        undone: {
          id: latest.id,
          userId: latest.user_id,
          productId: latest.product_id,
          decision: latest.decision as DecisionType,
          clientRequestId: latest.client_request_id ?? undefined,
          createdAt: new Date(latest.created_at).toISOString(),
          updatedAt: new Date(latest.updated_at).toISOString(),
        },
      };
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  const db = readLocalDb();
  const userSwipes = db.swipeDecisions
    .filter((s) => s.userId === params.userId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  if (userSwipes.length === 0) {
    return { ok: false, reason: "empty" };
  }
  const latest = userSwipes[0];
  if (params.expectedDecisionId && latest.id !== params.expectedDecisionId) {
    return { ok: false, reason: "stale", latestDecisionId: latest.id };
  }

  db.swipeDecisions = db.swipeDecisions.filter((s) => s.id !== latest.id);
  writeLocalDb(db);
  return { ok: true, undone: latest };
}

export async function listSavedProducts(userId: string): Promise<Product[]> {
  if (isNeonConfigured()) {
    const pool = getPgPool();
    const res = await pool.query(
      `SELECT p.*
       FROM liked_items l
       JOIN products p ON p.id = l.product_id
       WHERE l.user_id = $1
       ORDER BY l.created_at DESC`,
      [userId]
    );
    return res.rows.map(mapProductRow);
  }

  const swipes = await listUserSwipes(userId);
  const likedIds = swipes
    .filter((s) => s.decision === "like")
    .reverse()
    .map((s) => s.productId);

  if (likedIds.length === 0) return [];
  const { products } = await listProducts({
    includeDemo: true,
    activeOnly: false,
    usShippingOnly: true,
  });
  const byId = new Map(products.map((p) => [p.id, p]));
  return likedIds.map((id) => byId.get(id)).filter((p): p is Product => Boolean(p));
}

/**
 * Permanently removes a saved (liked) product from the user's Saved list
 * by removing from liked_items and converting its like decision to pass
 * so it stays removed across sessions and does not resurface as a liked item.
 */
export async function removeSavedProduct(params: {
  userId: string;
  productId: string;
}): Promise<{ removed: boolean }> {
  const now = new Date().toISOString();

  if (isNeonConfigured()) {
    const pool = getPgPool();
    const delLiked = await pool.query(
      `DELETE FROM liked_items WHERE user_id = $1 AND product_id = $2 RETURNING id`,
      [params.userId, params.productId]
    );
    const res = await pool.query(
      `UPDATE swipe_decisions
       SET decision = 'pass', updated_at = $3
       WHERE user_id = $1 AND product_id = $2 AND decision = 'like'
       RETURNING id`,
      [params.userId, params.productId, now]
    );
    return { removed: (delLiked.rowCount ?? 0) > 0 || (res.rowCount ?? 0) > 0 };
  }

  const db = readLocalDb();
  let removed = false;
  db.swipeDecisions = db.swipeDecisions.map((s) => {
    if (s.userId === params.userId && s.productId === params.productId && s.decision === "like") {
      removed = true;
      return { ...s, decision: "pass" as DecisionType, updatedAt: now };
    }
    return s;
  });
  if (removed) {
    writeLocalDb(db);
  }
  return { removed };
}

// ---------------------------------------------------------------------------
// Taste Profiles (Pinterest Board Tags)
// ---------------------------------------------------------------------------

const EMPTY_SUMMARY: BoardTagSummary = {
  style: [],
  color: [],
  category: [],
  silhouette: [],
};

export async function getTasteProfile(userId: string): Promise<TasteProfile> {
  if (isNeonConfigured()) {
    const pool = getPgPool();
    const res = await pool.query(
      `SELECT user_id, style_lean, favored_brands, preferred_size, clothing_sizes, shoe_size, preferred_season, min_budget_cents, max_budget_cents, prefer_fast_delivery, delivery_zip, feedback_dismissed_at, instagram_links, pinterest_url, board_tags, board_summary, board_status, updated_at
       FROM taste_profiles WHERE user_id = $1`,
      [userId]
    );
    if (res.rowCount && res.rowCount > 0) {
      const r = res.rows[0];
      const legacySize = String(r.preferred_size || "").trim().toUpperCase();
      const parsedSizes = Array.isArray(r.clothing_sizes)
        ? r.clothing_sizes.map((s: unknown) => String(s).trim().toUpperCase()).filter(Boolean)
        : [];
      const clothingSizes = parsedSizes.length > 0 ? parsedSizes : legacySize ? [legacySize] : [];
      return {
        userId: r.user_id,
        styleLean: (r.style_lean as TasteProfile["styleLean"]) || "",
        favoredBrands: Array.isArray(r.favored_brands)
          ? r.favored_brands.map(String)
          : [],
        preferredSize: legacySize || clothingSizes[0] || "",
        clothingSizes,
        shoeSize: String(r.shoe_size || ""),
        preferredSeason: (r.preferred_season as SeasonOption) || "",
        minBudgetCents:
          typeof r.min_budget_cents === "number" ? r.min_budget_cents : null,
        maxBudgetCents:
          typeof r.max_budget_cents === "number" ? r.max_budget_cents : null,
        preferFastDelivery: Boolean(r.prefer_fast_delivery),
        deliveryZip: String(r.delivery_zip || ""),
        feedbackDismissedAt: r.feedback_dismissed_at
          ? new Date(r.feedback_dismissed_at).toISOString()
          : null,
        instagramLinks: Array.isArray(r.instagram_links)
          ? r.instagram_links.map(String)
          : [],
        pinterestUrl: String(r.pinterest_url || ""),
        boardTags: (r.board_tags as Record<string, number>) || {},
        boardSummary: (r.board_summary as BoardTagSummary) || { ...EMPTY_SUMMARY },
        boardStatus: r.board_status as TasteProfile["boardStatus"],
        updatedAt: new Date(r.updated_at).toISOString(),
      };
    }
    return {
      userId,
      styleLean: "",
      favoredBrands: [],
      preferredSize: "",
      clothingSizes: [],
      shoeSize: "",
      preferredSeason: "",
      minBudgetCents: null,
      maxBudgetCents: null,
      preferFastDelivery: false,
      deliveryZip: "",
      feedbackDismissedAt: null,
      instagramLinks: [],
      pinterestUrl: "",
      boardTags: {},
      boardSummary: { ...EMPTY_SUMMARY },
      boardStatus: "none",
      updatedAt: new Date().toISOString(),
    };
  }

  const db = readLocalDb();
  const existing = db.tasteProfiles[userId];
  const existingSizes = existing
    ? Array.isArray(existing.clothingSizes) && existing.clothingSizes.length > 0
      ? existing.clothingSizes.map((s) => String(s).trim().toUpperCase()).filter(Boolean)
      : existing.preferredSize
        ? [existing.preferredSize.trim().toUpperCase()]
        : []
    : [];
  return existing
    ? {
        ...existing,
        styleLean: existing.styleLean ?? "",
        favoredBrands: Array.isArray(existing.favoredBrands)
          ? existing.favoredBrands
          : [],
        preferredSize: existing.preferredSize ?? existingSizes[0] ?? "",
        clothingSizes: existingSizes,
        shoeSize: existing.shoeSize ?? "",
        preferredSeason: existing.preferredSeason ?? "",
        minBudgetCents:
          typeof existing.minBudgetCents === "number"
            ? existing.minBudgetCents
            : null,
        maxBudgetCents:
          typeof existing.maxBudgetCents === "number"
            ? existing.maxBudgetCents
            : null,
        preferFastDelivery: Boolean(existing.preferFastDelivery),
        deliveryZip: existing.deliveryZip ?? "",
        feedbackDismissedAt: existing.feedbackDismissedAt ?? null,
        instagramLinks: Array.isArray(existing.instagramLinks)
          ? existing.instagramLinks
          : [],
        pinterestUrl: existing.pinterestUrl ?? "",
      }
    : {
        userId,
        styleLean: "",
        favoredBrands: [],
        preferredSize: "",
        clothingSizes: [],
        shoeSize: "",
        preferredSeason: "",
        minBudgetCents: null,
        maxBudgetCents: null,
        preferFastDelivery: false,
        deliveryZip: "",
        feedbackDismissedAt: null,
        instagramLinks: [],
        pinterestUrl: "",
        boardTags: {},
        boardSummary: { ...EMPTY_SUMMARY },
        boardStatus: "none",
        updatedAt: new Date().toISOString(),
      };
}

export async function saveTasteProfile(profile: TasteProfile): Promise<TasteProfile> {
  const normalizedSizes = Array.from(
    new Set(
      (profile.clothingSizes && profile.clothingSizes.length > 0
        ? profile.clothingSizes
        : profile.preferredSize
          ? [profile.preferredSize]
          : []
      )
        .map((s) => String(s).trim().toUpperCase())
        .filter(Boolean)
    )
  ).slice(0, 20);

  const updated: TasteProfile = {
    ...profile,
    styleLean: profile.styleLean ?? "",
    favoredBrands: profile.favoredBrands ?? [],
    preferredSize: normalizedSizes[0] ?? "",
    clothingSizes: normalizedSizes,
    shoeSize: (profile.shoeSize ?? "").trim().slice(0, 16),
    preferredSeason: (profile.preferredSeason ?? "") as SeasonOption,
    minBudgetCents:
      typeof profile.minBudgetCents === "number" && profile.minBudgetCents > 0
        ? Math.round(profile.minBudgetCents)
        : null,
    maxBudgetCents:
      typeof profile.maxBudgetCents === "number" && profile.maxBudgetCents > 0
        ? Math.round(profile.maxBudgetCents)
        : null,
    preferFastDelivery: Boolean(profile.preferFastDelivery),
    deliveryZip: (profile.deliveryZip ?? "").trim().slice(0, 10),
    feedbackDismissedAt: profile.feedbackDismissedAt ?? null,
    instagramLinks: profile.instagramLinks ?? [],
    pinterestUrl: profile.pinterestUrl ?? "",
    updatedAt: new Date().toISOString(),
  };

  if (isNeonConfigured()) {
    const pool = getPgPool();
    await pool.query(
      `INSERT INTO taste_profiles (user_id, style_lean, favored_brands, preferred_size, clothing_sizes, shoe_size, preferred_season, min_budget_cents, max_budget_cents, prefer_fast_delivery, delivery_zip, feedback_dismissed_at, instagram_links, pinterest_url, board_tags, board_summary, board_status, updated_at)
       VALUES ($1, $2, $3::jsonb, $4, $5::jsonb, $6, $7, $8, $9, $10, $11, $12, $13::jsonb, $14, $15::jsonb, $16::jsonb, $17, $18)
       ON CONFLICT (user_id) DO UPDATE SET
         style_lean = EXCLUDED.style_lean,
         favored_brands = EXCLUDED.favored_brands,
         preferred_size = EXCLUDED.preferred_size,
         clothing_sizes = EXCLUDED.clothing_sizes,
         shoe_size = EXCLUDED.shoe_size,
         preferred_season = EXCLUDED.preferred_season,
         min_budget_cents = EXCLUDED.min_budget_cents,
         max_budget_cents = EXCLUDED.max_budget_cents,
         prefer_fast_delivery = EXCLUDED.prefer_fast_delivery,
         delivery_zip = EXCLUDED.delivery_zip,
         feedback_dismissed_at = COALESCE(EXCLUDED.feedback_dismissed_at, taste_profiles.feedback_dismissed_at),
         instagram_links = EXCLUDED.instagram_links,
         pinterest_url = EXCLUDED.pinterest_url,
         board_tags = EXCLUDED.board_tags,
         board_summary = EXCLUDED.board_summary,
         board_status = EXCLUDED.board_status,
         updated_at = EXCLUDED.updated_at`,
      [
        updated.userId,
        updated.styleLean,
        JSON.stringify(updated.favoredBrands),
        updated.preferredSize,
        JSON.stringify(updated.clothingSizes ?? []),
        updated.shoeSize ?? "",
        updated.preferredSeason,
        updated.minBudgetCents ?? null,
        updated.maxBudgetCents,
        updated.preferFastDelivery,
        updated.deliveryZip,
        updated.feedbackDismissedAt,
        JSON.stringify(updated.instagramLinks),
        updated.pinterestUrl,
        JSON.stringify(updated.boardTags),
        JSON.stringify(updated.boardSummary),
        updated.boardStatus,
        updated.updatedAt,
      ]
    );
    return updated;
  }

  const db = readLocalDb();
  db.tasteProfiles[updated.userId] = updated;
  writeLocalDb(db);
  return updated;
}

// ---------------------------------------------------------------------------
// Beta Activity Analytics (Privacy-safe: event_name, timestamp, internal user_id only)
// ---------------------------------------------------------------------------

export type AnalyticsEventName =
  | "signup"
  | "onboarding_completed"
  | "swipe_like"
  | "swipe_pass"
  | "saved_remove"
  | "retailer_click";

export async function recordAnalyticsEvent(params: {
  userId: string;
  eventName: AnalyticsEventName;
}): Promise<void> {
  const id = `evt_${crypto.randomUUID()}`;
  const nowIso = new Date().toISOString();
  const eventDay = nowIso.slice(0, 10);

  try {
    if (isNeonConfigured()) {
      const pool = getPgPool();
      await pool.query(
        `INSERT INTO analytics_events (id, user_id, event_name, event_day, created_at)
         VALUES ($1, $2, $3, $4, $5)`,
        [id, params.userId, params.eventName, eventDay, nowIso]
      );
      return;
    }

    const db = readLocalDb();
    db.analyticsEvents = db.analyticsEvents || [];
    db.analyticsEvents.push({
      id,
      userId: params.userId,
      eventName: params.eventName,
      eventDay,
      createdAt: nowIso,
    });
    writeLocalDb(db);
  } catch {
    // Analytics must never interrupt user-facing flows
  }
}

export interface AdminBetaMetrics {
  generatedAt: string;
  totalSignups: number;
  completedOnboardings: number;
  usersWithSaves: number;
  returningUsers: number;
  excludedTestAccounts: number;
  eventCounts: Record<string, number>;
  recentUsers: Array<{
    userId: string;
    signupDate: string;
    onboarded: boolean;
    savedCount: number;
    activeDays: number;
    isReturning: boolean;
  }>;
  betaFeedback: Array<{
    userId: string;
    wouldBuy: "yes" | "maybe" | "no";
    styleDetection: "not_well" | "somewhat_well" | "very_well";
    wouldRecommend: "yes" | "maybe" | "no";
    comments: string;
    submittedDate: string;
    isTestAccount: boolean;
  }>;
}

export async function getUserBetaFeedback(userId: string): Promise<BetaFeedback | null> {
  if (isNeonConfigured()) {
    const pool = getPgPool();
    const res = await pool.query(
      `SELECT user_id, would_buy, style_detection, would_recommend, comments, created_at, updated_at
       FROM beta_feedback WHERE user_id = $1`,
      [userId]
    );
    if (!res.rowCount) return null;
    const r = res.rows[0];
    return {
      userId: String(r.user_id),
      wouldBuy: r.would_buy as BetaFeedback["wouldBuy"],
      styleDetection: r.style_detection as BetaFeedback["styleDetection"],
      wouldRecommend: r.would_recommend as BetaFeedback["wouldRecommend"],
      comments: String(r.comments || ""),
      createdAt: new Date(r.created_at).toISOString(),
      updatedAt: new Date(r.updated_at).toISOString(),
    };
  }

  const db = readLocalDb();
  return db.betaFeedback?.[userId] ?? null;
}

export async function saveBetaFeedback(params: {
  userId: string;
  wouldBuy: "yes" | "maybe" | "no";
  styleDetection: "not_well" | "somewhat_well" | "very_well";
  wouldRecommend: "yes" | "maybe" | "no";
  comments?: string;
}): Promise<BetaFeedback> {
  const nowIso = new Date().toISOString();
  const comments = (params.comments || "").trim().slice(0, 1000);

  if (isNeonConfigured()) {
    const pool = getPgPool();
    const res = await pool.query(
      `INSERT INTO beta_feedback (user_id, would_buy, style_detection, would_recommend, comments, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $6)
       ON CONFLICT (user_id) DO UPDATE SET
         would_buy = EXCLUDED.would_buy,
         style_detection = EXCLUDED.style_detection,
         would_recommend = EXCLUDED.would_recommend,
         comments = EXCLUDED.comments,
         updated_at = EXCLUDED.updated_at
       RETURNING user_id, would_buy, style_detection, would_recommend, comments, created_at, updated_at`,
      [
        params.userId,
        params.wouldBuy,
        params.styleDetection,
        params.wouldRecommend,
        comments,
        nowIso,
      ]
    );
    const r = res.rows[0];
    await pool.query(
      `INSERT INTO taste_profiles (user_id, feedback_dismissed_at, updated_at)
       VALUES ($1, $2, $2)
       ON CONFLICT (user_id) DO UPDATE SET feedback_dismissed_at = EXCLUDED.feedback_dismissed_at`,
      [params.userId, nowIso]
    );
    return {
      userId: String(r.user_id),
      wouldBuy: r.would_buy as BetaFeedback["wouldBuy"],
      styleDetection: r.style_detection as BetaFeedback["styleDetection"],
      wouldRecommend: r.would_recommend as BetaFeedback["wouldRecommend"],
      comments: String(r.comments || ""),
      createdAt: new Date(r.created_at).toISOString(),
      updatedAt: new Date(r.updated_at).toISOString(),
    };
  }

  const db = readLocalDb();
  db.betaFeedback = db.betaFeedback || {};
  const existing = db.betaFeedback[params.userId];
  const saved: BetaFeedback = {
    userId: params.userId,
    wouldBuy: params.wouldBuy,
    styleDetection: params.styleDetection,
    wouldRecommend: params.wouldRecommend,
    comments,
    createdAt: existing?.createdAt || nowIso,
    updatedAt: nowIso,
  };
  db.betaFeedback[params.userId] = saved;
  if (db.tasteProfiles[params.userId]) {
    db.tasteProfiles[params.userId].feedbackDismissedAt = nowIso;
  }
  writeLocalDb(db);
  return saved;
}

export async function dismissBetaFeedback(userId: string): Promise<void> {
  const nowIso = new Date().toISOString();
  if (isNeonConfigured()) {
    const pool = getPgPool();
    await pool.query(
      `INSERT INTO taste_profiles (user_id, feedback_dismissed_at, updated_at)
       VALUES ($1, $2, $2)
       ON CONFLICT (user_id) DO UPDATE SET feedback_dismissed_at = EXCLUDED.feedback_dismissed_at`,
      [userId, nowIso]
    );
    return;
  }
  const db = readLocalDb();
  if (db.tasteProfiles[userId]) {
    db.tasteProfiles[userId].feedbackDismissedAt = nowIso;
    writeLocalDb(db);
  }
}

const RETURNING_ACTION_EVENTS = new Set([
  "swipe_like",
  "swipe_pass",
  "retailer_click",
]);

export async function getAdminBetaMetrics(): Promise<AdminBetaMetrics> {
  let allUsers: Array<{ id: string; email: string; createdAt: string }> = [];
  let onboardedIds = new Set<string>();
  let allSwipes: Array<{ userId: string; decision: string; createdAt: string }> = [];
  let allEvents: Array<{ userId: string; eventName: string; eventDay: string }> = [];
  let allFeedback: BetaFeedback[] = [];

  if (isNeonConfigured()) {
    const pool = getPgPool();
    const [uRes, tRes, sRes, eRes, fRes] = await Promise.all([
      pool.query(`SELECT id, email, created_at FROM users ORDER BY created_at DESC`),
      pool.query(`SELECT user_id FROM taste_profiles WHERE board_status = 'analyzed'`),
      pool.query(`SELECT user_id, decision, created_at FROM swipe_decisions`),
      pool.query(`SELECT user_id, event_name, event_day FROM analytics_events`),
      pool.query(
        `SELECT user_id, would_buy, style_detection, would_recommend, comments, created_at, updated_at
         FROM beta_feedback ORDER BY updated_at DESC`
      ),
    ]);

    allUsers = uRes.rows.map((r) => ({
      id: String(r.id),
      email: String(r.email),
      createdAt: new Date(r.created_at).toISOString(),
    }));
    onboardedIds = new Set(tRes.rows.map((r) => String(r.user_id)));
    allSwipes = sRes.rows.map((r) => ({
      userId: String(r.user_id),
      decision: String(r.decision),
      createdAt: new Date(r.created_at).toISOString(),
    }));
    allEvents = eRes.rows.map((r) => ({
      userId: String(r.user_id),
      eventName: String(r.event_name),
      eventDay: String(r.event_day).slice(0, 10),
    }));
    allFeedback = fRes.rows.map((r) => ({
      userId: String(r.user_id),
      wouldBuy: r.would_buy as BetaFeedback["wouldBuy"],
      styleDetection: r.style_detection as BetaFeedback["styleDetection"],
      wouldRecommend: r.would_recommend as BetaFeedback["wouldRecommend"],
      comments: String(r.comments || ""),
      createdAt: new Date(r.created_at).toISOString(),
      updatedAt: new Date(r.updated_at).toISOString(),
    }));
  } else {
    const db = readLocalDb();
    allUsers = db.users.map((u) => ({ id: u.id, email: u.email, createdAt: u.createdAt }));
    for (const tp of Object.values(db.tasteProfiles)) {
      if (tp.boardStatus === "analyzed") onboardedIds.add(tp.userId);
    }
    allSwipes = db.swipeDecisions.map((s) => ({
      userId: s.userId,
      decision: s.decision,
      createdAt: s.createdAt,
    }));
    allEvents = (db.analyticsEvents || []).map((e) => ({
      userId: e.userId,
      eventName: e.eventName,
      eventDay: e.eventDay,
    }));
    allFeedback = Object.values(db.betaFeedback || {}).sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt)
    );
  }

  const betaUsers = allUsers.filter((u) => !isTestAccountEmail(u.email));
  const excludedTestAccounts = allUsers.length - betaUsers.length;
  const betaUserIds = new Set(betaUsers.map((u) => u.id));

  const savedCountByUser = new Map<string, number>();
  const actionDaysByUser = new Map<string, Set<string>>();

  for (const s of allSwipes) {
    if (!betaUserIds.has(s.userId)) continue;
    if (s.decision === "like") {
      savedCountByUser.set(s.userId, (savedCountByUser.get(s.userId) ?? 0) + 1);
    }
    const day = s.createdAt.slice(0, 10);
    if (!actionDaysByUser.has(s.userId)) actionDaysByUser.set(s.userId, new Set());
    actionDaysByUser.get(s.userId)!.add(day);
  }

  const eventCounts: Record<string, number> = {};
  for (const e of allEvents) {
    if (!betaUserIds.has(e.userId)) continue;
    eventCounts[e.eventName] = (eventCounts[e.eventName] ?? 0) + 1;
    if (RETURNING_ACTION_EVENTS.has(e.eventName)) {
      if (!actionDaysByUser.has(e.userId)) actionDaysByUser.set(e.userId, new Set());
      actionDaysByUser.get(e.userId)!.add(e.eventDay);
    }
  }

  let completedOnboardings = 0;
  let usersWithSaves = 0;
  let returningUsers = 0;

  const recentUsers = betaUsers.map((u) => {
    const signupDay = u.createdAt.slice(0, 10);
    const onboarded = onboardedIds.has(u.id);
    const savedCount = savedCountByUser.get(u.id) ?? 0;
    const actionDays = actionDaysByUser.get(u.id) ?? new Set<string>();
    // Returning user: performed a swipe, save, or retailer click on a different calendar day
    // than their signup day (or across >= 2 distinct calendar days). Counted once per user.
    const hasDifferentDayAction =
      actionDays.size >= 2 ||
      Array.from(actionDays).some((d) => d !== signupDay);

    if (onboarded) completedOnboardings += 1;
    if (savedCount > 0) usersWithSaves += 1;
    if (hasDifferentDayAction) returningUsers += 1;

    return {
      userId: u.id,
      signupDate: signupDay,
      onboarded,
      savedCount,
      activeDays: actionDays.size,
      isReturning: hasDifferentDayAction,
    };
  });

  const userEmailById = new Map(allUsers.map((u) => [u.id, u.email]));
  const betaFeedback = allFeedback.map((f) => ({
    userId: f.userId,
    wouldBuy: f.wouldBuy,
    styleDetection: f.styleDetection,
    wouldRecommend: f.wouldRecommend,
    comments: f.comments,
    submittedDate: f.updatedAt.slice(0, 10),
    isTestAccount: isTestAccountEmail(userEmailById.get(f.userId) || ""),
  }));

  return {
    generatedAt: new Date().toISOString(),
    totalSignups: betaUsers.length,
    completedOnboardings,
    usersWithSaves,
    returningUsers,
    excludedTestAccounts,
    eventCounts,
    recentUsers: recentUsers.slice(0, 50),
    betaFeedback: betaFeedback.slice(0, 50),
  };
}
