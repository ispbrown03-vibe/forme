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

const WINTER_BLOCKED_CATEGORY_REGEX =
  /\b(dress|dresses|sundress|short|shorts|skort|sandal|sandals)\b/i;

const WINTER_EXCEPTION_TITLE_REGEX =
  /\b(wool|knit|cashmere|heavy|winter)\b/i;

/**
 * Strict Seasonal Hard Filter:
 * When season is "winter", completely removes dresses, shorts, and sandals
 * UNLESS the title explicitly contains "wool", "knit", "cashmere", "heavy", or "winter".
 */
export function isBlockedBySeasonHardFilter(
  item: { name?: string; title?: string; category?: string },
  season?: "winter" | "spring" | "summer" | "fall" | ""
): boolean {
  if (season !== "winter") return false;
  const title = (item.name || item.title || "").trim();
  const cat = (item.category || "").trim().toLowerCase();
  const isWarmWeather =
    cat === "dresses" ||
    cat === "shorts" ||
    cat === "sandals" ||
    WINTER_BLOCKED_CATEGORY_REGEX.test(`${cat} ${title}`);
  if (!isWarmWeather) return false;
  return !WINTER_EXCEPTION_TITLE_REGEX.test(title);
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
