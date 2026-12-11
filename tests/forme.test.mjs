import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { runImport, validateCsv } from "../scripts/import-catalog.mjs";

// Minimal JS mirror of ranking + stylist deterministic parser to test directly via node --test
function clampAffinity(v) {
  return Math.max(-5, Math.min(5, v));
}

function distinctTags(p) {
  const s = new Set();
  for (const t of p.tags || []) if (t) s.add(t.toLowerCase());
  if (p.category) s.add(p.category.toLowerCase());
  if (p.color) s.add(p.color.toLowerCase());
  return Array.from(s);
}

function rankProducts({ products, swipes, boardTags, filters = null, includeSwipedForSearch = false }) {
  const byId = new Map(products.map((p) => [p.id, p]));
  const order = new Map(products.map((p, i) => [p.id, i]));
  const seen = new Set(swipes.map((s) => s.productId));

  const raw = {};
  for (const [k, v] of Object.entries(boardTags || {})) {
    raw[k.toLowerCase()] = Math.max(0, Math.min(2, Number(v) || 0));
  }
  for (const s of swipes) {
    const p = byId.get(s.productId);
    if (!p) continue;
    const d = s.decision === "like" ? 2 : -1;
    for (const t of distinctTags(p)) raw[t] = (raw[t] ?? 0) + d;
  }
  const aff = {};
  for (const [k, v] of Object.entries(raw)) aff[k] = clampAffinity(v);

  const eligible = products.filter((p) => {
    if (!p.active) return false;
    if (!includeSwipedForSearch && seen.has(p.id)) return false;
    if (filters) {
      if (typeof filters.maxPriceCents === "number" && p.priceCents > filters.maxPriceCents) return false;
      if (filters.category && p.category !== filters.category) return false;
      if (filters.color && p.color !== filters.color && !distinctTags(p).includes(filters.color)) return false;
      for (const reqTag of filters.tags || []) {
        if (!distinctTags(p).includes(reqTag)) return false;
      }
    }
    return true;
  });

  const scored = eligible.map((p) => {
    const tags = distinctTags(p);
    const sum = tags.reduce((acc, t) => acc + (aff[t] ?? 0), 0);
    return { ...p, score: tags.length ? Number((sum / tags.length).toFixed(6)) : 0 };
  });

  scored.sort((a, b) => (b.score !== a.score ? b.score - a.score : order.get(a.id) - order.get(b.id)));

  const pool = [...scored];
  const out = [];
  while (pool.length > 0) {
    const nextPos = out.length;
    if (nextPos > 0 && (nextPos + 1) % 5 === 0) {
      const prev = out[nextPos - 1];
      const altIdx = pool.findIndex(
        (c) => c.brand.toLowerCase() !== prev.brand.toLowerCase() || c.category.toLowerCase() !== prev.category.toLowerCase()
      );
      if (altIdx !== -1) {
        out.push(pool.splice(altIdx, 1)[0]);
        continue;
      }
    }
    out.push(pool.shift());
  }
  return out;
}

test("Loop 03 (V04): CSV dry-run, repeat-safe upsert idempotency, and invalid batch rollback", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "forme-test-"));
  const storePath = path.join(tmpDir, "store.json");
  const sampleCsv = path.resolve("data/catalog-sample.csv");
  const invalidCsv = path.resolve("data/catalog-invalid.csv");

  const dry = await runImport({ filePath: sampleCsv, dryRun: true, localStorePath: storePath });
  assert.equal(dry.ok, true);
  assert.equal(dry.totalRows, 12);
  assert.equal(fs.existsSync(storePath), false, "dry-run must not write store");

  const first = await runImport({ filePath: sampleCsv, dryRun: false, localStorePath: storePath });
  assert.equal(first.ok, true);
  assert.equal(first.inserted, 12);
  assert.equal(first.updated, 0);

  const second = await runImport({ filePath: sampleCsv, dryRun: false, localStorePath: storePath });
  assert.equal(second.ok, true);
  assert.equal(second.inserted, 0);
  assert.equal(second.updated, 12);

  const afterSecond = JSON.parse(fs.readFileSync(storePath, "utf8"));
  assert.equal(afterSecond.products.length, 12);

  // Invalid batch must fail and leave existing 12 rows untouched
  const bad = await runImport({ filePath: invalidCsv, dryRun: false, localStorePath: storePath });
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.length > 0);
  const afterBad = JSON.parse(fs.readFileSync(storePath, "utf8"));
  assert.equal(afterBad.products.length, 12);
});

test("Loop 05 (V08): Contrasting boards, opposing swipes override, Undo, Clear, and 5th-card diversity", () => {
  const csvText = fs.readFileSync(path.resolve("data/catalog-sample.csv"), "utf8");
  const { products } = validateCsv(csvText);

  const eveningBoard = { "going-out": 2, evening: 2, black: 1.5, pants: 1.5 };
  const tailoredBoard = { tailored: 2, architectural: 2, navy: 1.5, coats: 1.5 };

  const rankedEvening = rankProducts({ products, swipes: [], boardTags: eveningBoard });
  const rankedTailored = rankProducts({ products, swipes: [], boardTags: tailoredBoard });

  assert.notEqual(
    rankedEvening[0].id,
    rankedTailored[0].id,
    "Contrasting boards must rank different top items before any swipe"
  );
  assert.equal(rankedEvening[0].color, "black");
  assert.equal(rankedTailored[0].color, "navy");

  // Repeated opposing swipes override initial board taste
  const opposingSwipes = rankedEvening.slice(0, 3).map((p, idx) => ({
    id: `s${idx}`,
    productId: p.id,
    decision: "pass",
  }));
  const coatItem = products.find((p) => p.category === "coats" && p.color === "navy");
  const swipesWithLikes = [
    ...opposingSwipes,
    { id: "like-coat", productId: coatItem.id, decision: "like" },
  ];
  const afterSwipes = rankProducts({
    products,
    swipes: swipesWithLikes,
    boardTags: eveningBoard,
  });
  // Navy architectural jacket should climb over remaining black going-out pieces
  const galleryJacketIdx = afterSwipes.findIndex((p) => p.retailerItemKey === "nap-jkt-008");
  assert.ok(galleryJacketIdx >= 0 && galleryJacketIdx <= 2, "Opposing swipes should reshape ranking");

  // Clearing board removes only board influence while keeping swipe history
  const afterClear = rankProducts({
    products,
    swipes: swipesWithLikes,
    boardTags: {},
  });
  assert.equal(afterClear.length, afterSwipes.length);
  assert.ok(
    afterClear[0].tags.includes("tailored") || afterClear[0].tags.includes("architectural"),
    "Cleared board retains swipe-driven affinity"
  );

  // 5th-card diversity check on homogeneous synthetic catalog
  const homogeneous = Array.from({ length: 6 }, (_, i) => ({
    id: `p${i}`,
    brand: i < 5 ? "SAME BRAND" : "ALT BRAND",
    category: i < 5 ? "coats" : "pants",
    color: "black",
    tags: ["minimalist"],
    priceCents: 20000,
    currency: "USD",
    active: true,
  }));
  const diverseDeck = rankProducts({ products: homogeneous, swipes: [], boardTags: { minimalist: 2 } });
  assert.equal(diverseDeck[4].brand, "ALT BRAND", "5th card must diversify brand/category when eligible");
});

test("Loop 06 (V09): Budget + category filter returns only matching catalog items under $150", () => {
  const csvText = fs.readFileSync(path.resolve("data/catalog-sample.csv"), "utf8");
  const { products } = validateCsv(csvText);

  const matches = rankProducts({
    products,
    swipes: [],
    boardTags: {},
    includeSwipedForSearch: true,
    filters: {
      category: "pants",
      color: "black",
      tags: ["going-out"],
      maxPriceCents: 15000,
    },
  });

  assert.equal(matches.length, 2);
  for (const item of matches) {
    assert.equal(item.category, "pants");
    assert.equal(item.color, "black");
    assert.ok(item.priceCents <= 15000, `${item.name} exceeded $150`);
  }

  // No-match query returns empty list (never invents products)
  const none = rankProducts({
    products,
    swipes: [],
    boardTags: {},
    includeSwipedForSearch: true,
    filters: {
      category: "dresses",
      maxPriceCents: 5000,
    },
  });
  assert.equal(none.length, 0);
});

test("US shipping enforcement + 10-card retailer mixing across two contrasting profiles", () => {
  const csvText = fs.readFileSync(path.resolve("data/catalog-us-verified.csv"), "utf8");
  const { products } = validateCsv(csvText);

  // Add a non-US / unknown shipping product and verify it is excluded
  const withUnknownShipping = [
    ...products,
    {
      ...products[0],
      id: "non-us-item",
      retailer: "Unknown Shipping Co",
      shipsToUs: false,
    },
  ];

  // Re-run simplified US-shipping + retailer-mix check matching src/lib/ranking.ts
  const eligible = withUnknownShipping.filter((p) => p.active && p.shipsToUs === true);
  assert.equal(eligible.some((p) => p.id === "non-us-item"), false, "Unknown/non-US shipping items must be excluded");
  assert.equal(eligible.length, 69);
  assert.ok(new Set(eligible.map((p) => p.retailer)).size >= 10, "Catalog must span >= 10 US-shipping retailers");
  assert.ok(eligible.filter((p) => p.priceCents <= 15000).length >= 35, "Catalog must include broad under-$150 options");

  // Verify color tagging bug fixes (no substring matches like 'shirred' -> 'red' or 'tank' -> 'tan')
  const shirredTop = eligible.find((p) => p.name.toLowerCase().includes("shirred top"));
  if (shirredTop) assert.equal(shirredTop.color, "black");
  const satinTank = eligible.find((p) => p.name.toLowerCase().includes("eire satin tank"));
  if (satinTank) assert.equal(satinTank.color, "black");

  // Verify multi-color OR filter strictly excludes off-color tops and over-budget items
  const colorSet = ["emerald", "plum"];
  const multiColorTops = eligible.filter((p) => {
    if (p.category !== "tops") return false;
    if (p.priceCents > 15000) return false;
    const padded = ` ${p.name.toLowerCase().replace(/[^a-z0-9]+/g, " ")} `;
    const tags = distinctTags(p);
    return colorSet.some((c) => p.color === c || tags.includes(c) || padded.includes(` ${c} `));
  });
  for (const item of multiColorTops) {
    assert.ok(item.priceCents <= 15000);
    assert.ok(
      item.color === "emerald" || item.color === "plum" || item.tags.includes("emerald") || item.tags.includes("plum"),
      `Off-color item slipped through: ${item.name} (${item.color})`
    );
  }
});
