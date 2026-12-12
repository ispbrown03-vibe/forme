/**
 * Default apparel-only filter & junk category blocker for DRESSVO Discover.
 * Excludes socks, baby/kids/toddler, sleepwear/pajamas, underwear, and non-apparel
 * unless explicitly requested in Stylist Search.
 */

const BLOCKED_JUNK_REGEX =
  /\b(sock|socks|baby|babies|infant|newborn|kids|kid|toddler|toddlers|youth|boys|girls|child|children|sleepwear|pajama|pajamas|pyjama|pyjamas|nightgown|underwear|lingerie|brief|briefs|boxer|boxers|panties|thong|hosiery|tights)\b/i;

export const ALLOWED_APPAREL_CATEGORIES = new Set([
  "tops",
  "pants",
  "denim",
  "skirts",
  "bottoms",
  "dresses",
  "jackets",
  "coats",
  "knitwear",
  "outerwear",
  "blazers",
]);

export function isBlockedJunkItem(item: {
  name?: string;
  title?: string;
  category?: string;
  tags?: string[];
  rawCategoryText?: string;
}): boolean {
  const haystack = [
    item.name || "",
    item.title || "",
    item.category || "",
    item.rawCategoryText || "",
    ...(Array.isArray(item.tags) ? item.tags : []),
  ].join(" ");
  return BLOCKED_JUNK_REGEX.test(haystack);
}

export function isAllowedDefaultApparel(item: {
  name?: string;
  title?: string;
  category?: string;
  tags?: string[];
  rawCategoryText?: string;
}): boolean {
  if (isBlockedJunkItem(item)) return false;
  const cat = (item.category || "").trim().toLowerCase();
  if (!cat) return false;
  return ALLOWED_APPAREL_CATEGORIES.has(cat);
}
