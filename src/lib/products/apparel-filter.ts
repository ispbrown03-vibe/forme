/**
 * Global Hard Regex Block & Default Apparel Filter for DRESSVO.
 * Permanently blocks baby/kids/toddler/infant/newborn, socks, sleepwear, underwear,
 * and enforces strict Winter seasonal exclusions (including summer linen sets).
 */

const HARD_BABY_KIDS_REGEX =
  /\b(baby|babies|infant|infants|toddler|toddlers|kids|kid|newborn|newborns|onesie|onesies|youth|boys|boy's|girls|girl's|child|children|junior|juniors|0-3m|3-6m|6-12m|12-18m|18-24m|2t|3t|4t|5t)\b/i;

const BLOCKED_JUNK_REGEX =
  /\b(sock|socks|sleepwear|pajama|pajamas|pyjama|pyjamas|nightgown|underwear|lingerie|brief|briefs|boxer|boxers|panties|thong|hosiery|tights)\b/i;

const WINTER_BLOCKED_CATEGORY_REGEX =
  /\b(dress|dresses|sundress|short|shorts|skort|sandal|sandals|linen|beach|resort|bikini|swimsuit|swimwear|tube top|halter|camisole|cami|tank top)\b/i;

const WINTER_EXCEPTION_TITLE_REGEX =
  /\b(wool|knit|cashmere|heavy|winter)\b/i;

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

/**
 * Global Hard Regex Block: permanently excludes baby/infant/toddler/kids/newborn
 * across title, description, category, age, and tags. Never relies on tags alone.
 */
export function isHardBlockedBabyOrKids(item: {
  name?: string;
  title?: string;
  description?: string;
  category?: string;
  age?: string;
  tags?: string[];
  rawCategoryText?: string;
}): boolean {
  const age = (item.age || "").trim().toLowerCase();
  if (age && age !== "adult" && /(baby|infant|toddler|kid|child|youth|newborn)/i.test(age)) {
    return true;
  }
  const haystack = [
    item.name || "",
    item.title || "",
    item.description || "",
    item.category || "",
    item.rawCategoryText || "",
    ...(Array.isArray(item.tags) ? item.tags : []),
  ].join(" ");
  return HARD_BABY_KIDS_REGEX.test(haystack);
}

export function isBlockedJunkItem(item: {
  name?: string;
  title?: string;
  description?: string;
  category?: string;
  age?: string;
  tags?: string[];
  rawCategoryText?: string;
}): boolean {
  if (isHardBlockedBabyOrKids(item)) return true;
  const haystack = [
    item.name || "",
    item.title || "",
    item.description || "",
    item.category || "",
    item.rawCategoryText || "",
    ...(Array.isArray(item.tags) ? item.tags : []),
  ].join(" ");
  return BLOCKED_JUNK_REGEX.test(haystack);
}

/**
 * Strict Seasonal Hard Filter:
 * When season is "winter", completely removes dresses, shorts, sandals,
 * and summer linen/beach/resort/tank pieces UNLESS the title explicitly
 * contains "wool", "knit", "cashmere", "heavy", or "winter".
 */
export function isBlockedBySeasonHardFilter(
  item: { name?: string; title?: string; description?: string; category?: string },
  season?: "winter" | "spring" | "summer" | "fall" | ""
): boolean {
  if (season !== "winter") return false;
  const title = (item.name || item.title || "").trim();
  const desc = (item.description || "").trim();
  const cat = (item.category || "").trim().toLowerCase();
  const isWarmWeather =
    cat === "dresses" ||
    cat === "shorts" ||
    cat === "sandals" ||
    WINTER_BLOCKED_CATEGORY_REGEX.test(`${cat} ${title} ${desc}`);
  if (!isWarmWeather) return false;
  return !WINTER_EXCEPTION_TITLE_REGEX.test(title);
}

export function isAllowedDefaultApparel(item: {
  name?: string;
  title?: string;
  description?: string;
  category?: string;
  age?: string;
  tags?: string[];
  rawCategoryText?: string;
}): boolean {
  if (isBlockedJunkItem(item)) return false;
  const cat = (item.category || "").trim().toLowerCase();
  if (!cat) return false;
  return ALLOWED_APPAREL_CATEGORIES.has(cat);
}
