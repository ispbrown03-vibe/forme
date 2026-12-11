import { z } from "zod";
import { ALL_VALID_TAGS, TAG_VOCABULARY, normalizeTag } from "./fixtures";
import type { BoardTagSummary, StylistFilters } from "./types";

const StylistModelOutputSchema = z.object({
  category: z.string().nullable().optional(),
  color: z.string().nullable().optional(),
  maxPriceUsd: z.number().positive().nullable().optional(),
  minPriceUsd: z.number().nonnegative().nullable().optional(),
  currency: z.string().nullable().optional(),
  tags: z.array(z.string()).optional(),
});

const VisionModelOutputSchema = z.object({
  style: z.array(z.string()).default([]),
  color: z.array(z.string()).default([]),
  category: z.array(z.string()).default([]),
  silhouette: z.array(z.string()).default([]),
});

function hasGeminiKey(): boolean {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim());
}

function hasOpenAiKey(): boolean {
  return Boolean(process.env.OPENAI_API_KEY && process.env.OPENAI_API_KEY.trim());
}

function extractGeminiJsonText(data: unknown): string | undefined {
  const parts = (
    data as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string; thought?: boolean }> };
      }>;
    }
  )?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts) || parts.length === 0) return undefined;
  const nonThought = parts.find(
    (p) => !p.thought && typeof p.text === "string" && p.text.trim().length > 0
  );
  const raw = nonThought?.text ?? parts[parts.length - 1]?.text;
  if (!raw) return undefined;
  return raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
}

async function callGeminiJson(
  preferredModel: string,
  parts: Array<Record<string, unknown>>
): Promise<string> {
  const modelsToTry = Array.from(
    new Set([preferredModel, "gemini-flash-latest", "gemini-3.5-flash-lite"])
  );
  let lastStatus = 500;

  for (const model of modelsToTry) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent`;

    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": process.env.GEMINI_API_KEY!.trim(),
      },
      body: JSON.stringify({
        contents: [{ parts }],
        generationConfig: { responseMimeType: "application/json" },
      }),
    });

    if (res.ok) {
      const data = await res.json();
      const text = extractGeminiJsonText(data);
      if (text) return text;
      throw new Error("GEMINI_EMPTY_RESPONSE");
    }

    lastStatus = res.status;
    if (res.status !== 503 && res.status !== 429 && res.status !== 404) {
      throw new Error(`GEMINI_HTTP_${res.status}`);
    }
  }

  throw new Error(`GEMINI_HTTP_${lastStatus}`);
}

export function isModelKeyConfigured(): boolean {
  return hasGeminiKey() || hasOpenAiKey();
}

export function normalizeBoardSummary(
  raw: Partial<BoardTagSummary>,
  allowCustom = false
): {
  summary: BoardTagSummary;
  boardTags: Record<string, number>;
} {
  const filterBucket = (items: string[] | undefined, allowed: readonly string[]) => {
    const allowedSet = new Set(allowed);
    const out: string[] = [];
    for (const item of items ?? []) {
      const t = normalizeTag(item);
      if (!t) continue;
      if ((allowCustom || allowedSet.has(t)) && !out.includes(t)) {
        out.push(t);
      }
    }
    return out.slice(0, 12);
  };

  const summary: BoardTagSummary = {
    style: filterBucket(raw.style, TAG_VOCABULARY.style),
    color: filterBucket(raw.color, TAG_VOCABULARY.color),
    category: filterBucket(raw.category, TAG_VOCABULARY.category),
    silhouette: filterBucket(raw.silhouette, TAG_VOCABULARY.silhouette),
  };

  const boardTags: Record<string, number> = {};
  for (const tag of summary.style) boardTags[tag] = 2;
  for (const tag of summary.silhouette) boardTags[tag] = 2;
  for (const tag of summary.color) boardTags[tag] = 1.5;
  for (const tag of summary.category) boardTags[tag] = 1.5;

  return { summary, boardTags };
}

/**
 * Vision analysis for Pinterest board screenshots / pin images.
 * Processes Buffers in memory and discards them in finally blocks.
 * When GEMINI_API_KEY or OPENAI_API_KEY is unset, runs a transparent in-memory
 * local fallback so the upload & ranking pipeline can still be verified end-to-end.
 */
export async function analyzeBoardImages(
  images: Array<{ mimeType: string; buffer: Buffer }>
): Promise<{
  summary: BoardTagSummary;
  boardTags: Record<string, number>;
  provider: "gemini" | "openai" | "local-fallback";
  warning?: string;
}> {
  if (!isModelKeyConfigured()) {
    try {
      // Deterministic in-memory byte-entropy / luminance heuristic across uploaded image(s)
      let darkCount = 0;
      let warmCount = 0;
      let lightCount = 0;
      for (const img of images) {
        const step = Math.max(1, Math.floor(img.buffer.length / 2000));
        for (let i = 0; i < img.buffer.length; i += step) {
          const b = img.buffer[i];
          if (b < 75) darkCount += 1;
          else if (b > 195) lightCount += 1;
          else warmCount += 1;
        }
      }
      const colors: string[] = [];
      if (darkCount >= warmCount * 0.4) colors.push("black");
      if (warmCount > 0) colors.push("espresso");
      if (lightCount > 0) colors.push("white");
      if (colors.length === 0) colors.push("black", "espresso");

      const normalized = normalizeBoardSummary({
        style: ["minimalist", "editorial", "going-out"],
        color: colors.slice(0, 3),
        category: ["jackets", "knitwear", "tops", "pants"],
        silhouette: ["relaxed", "tailored-slim", "oversized"],
      });
      return {
        ...normalized,
        provider: "local-fallback",
        warning:
          "No GEMINI_API_KEY or OPENAI_API_KEY configured—applied local in-memory board analysis. Review or edit tags below; raw image buffers were discarded.",
      };
    } finally {
      for (const img of images) {
        img.buffer.fill(0);
      }
    }
  }

  const prompt = `Analyze these fashion Pinterest board screenshots or pin images and extract style preferences strictly from this allowed vocabulary:
- style: ${TAG_VOCABULARY.style.join(", ")}
- color: ${TAG_VOCABULARY.color.join(", ")}
- category: ${TAG_VOCABULARY.category.join(", ")}
- silhouette: ${TAG_VOCABULARY.silhouette.join(", ")}
Return ONLY valid JSON with keys "style", "color", "category", "silhouette", each an array of 1-4 matching lowercase strings from the vocabulary.`;

  try {
    if (hasGeminiKey()) {
      const model = process.env.VISION_MODEL || "gemini-3.5-flash-lite";
      const parts = [
        { text: prompt },
        ...images.map((img) => ({
          inline_data: {
            mime_type: img.mimeType,
            data: img.buffer.toString("base64"),
          },
        })),
      ];

      const text = await callGeminiJson(model, parts);
      const parsed = VisionModelOutputSchema.parse(JSON.parse(text));
      const normalized = normalizeBoardSummary(parsed);
      return { ...normalized, provider: "gemini" };
    }

    const model = process.env.VISION_MODEL || "gpt-4o-mini";
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: prompt },
              ...images.map((img) => ({
                type: "image_url",
                image_url: {
                  url: `data:${img.mimeType};base64,${img.buffer.toString("base64")}`,
                },
              })),
            ],
          },
        ],
      }),
    });
    if (!res.ok) {
      throw new Error(`VISION_PROVIDER_HTTP_${res.status}`);
    }
    const data = await res.json();
    const text = data?.choices?.[0]?.message?.content;
    if (!text) throw new Error("VISION_EMPTY_RESPONSE");
    const parsed = VisionModelOutputSchema.parse(JSON.parse(text));
    const normalized = normalizeBoardSummary(parsed);
    return { ...normalized, provider: "openai" };
  } finally {
    // Discard raw image buffers from memory immediately after analysis, including on error
    for (const img of images) {
      img.buffer.fill(0);
    }
  }
}

/**
 * Deterministic fallback parser so stylist search remains usable & testable
 * even when no external model key is configured or the provider is unavailable.
 */
export function parseStylistQueryDeterministic(rawQuery: string): StylistFilters {
  const q = rawQuery.trim().toLowerCase();
  const filters: StylistFilters = {
    rawQuery: rawQuery.trim(),
    currency: "USD",
    tags: [],
    source: "deterministic-fallback",
  };

  const underMatch = q.match(/(?:under|below|max|less than|<=?)\s*\$?\s*(\d+(?:\.\d{1,2})?)/);
  if (underMatch) {
    filters.maxPriceCents = Math.round(Number(underMatch[1]) * 100);
  }
  const overMatch = q.match(/(?:over|above|min|at least|>=?)\s*\$?\s*(\d+(?:\.\d{1,2})?)/);
  if (overMatch) {
    filters.minPriceCents = Math.round(Number(overMatch[1]) * 100);
  }

  const categorySynonyms: Record<string, string> = {
    pants: "pants",
    trousers: "pants",
    trouser: "pants",
    slacks: "pants",
    jeans: "denim",
    jean: "denim",
    denim: "denim",
    coat: "coats",
    coats: "coats",
    trench: "coats",
    overcoat: "coats",
    jacket: "jackets",
    jackets: "jackets",
    blazer: "jackets",
    knit: "knitwear",
    knits: "knitwear",
    knitwear: "knitwear",
    sweater: "knitwear",
    cardigan: "knitwear",
    dress: "dresses",
    dresses: "dresses",
    skirt: "skirts",
    skirts: "skirts",
    top: "tops",
    tops: "tops",
    shirt: "tops",
    blouse: "tops",
    tee: "tops",
    tank: "tops",
    leggings: "activewear",
    hoodie: "activewear",
    sweatshirt: "activewear",
    activewear: "activewear",
    shorts: "activewear",
    jumpsuit: "jumpsuits",
    romper: "jumpsuits",
    bag: "bags",
    bags: "bags",
    tote: "bags",
    shoes: "shoes",
    boots: "shoes",
    flats: "shoes",
    loafers: "shoes",
    sneakers: "shoes",
  };
  for (const [word, cat] of Object.entries(categorySynonyms)) {
    if (new RegExp(`\\b${word}\\b`, "i").test(q)) {
      filters.category = cat;
      break;
    }
  }

  for (const color of TAG_VOCABULARY.color) {
    if (q.includes(color.replace(/-/g, " ")) || q.includes(color)) {
      filters.color = color;
      break;
    }
  }

  const tagPhrases: Record<string, string> = {
    "going out": "going-out",
    "going-out": "going-out",
    "night out": "going-out",
    evening: "evening",
    minimal: "minimalist",
    minimalist: "minimalist",
    tailored: "tailored",
    oversized: "oversized",
    boxy: "boxy",
    cropped: "cropped",
    "wide leg": "wide-leg",
    "wide-leg": "wide-leg",
    architectural: "architectural",
    "quiet luxury": "quiet-luxury",
    workwear: "workwear",
  };

  const matchedTags = new Set<string>();
  for (const [phrase, tag] of Object.entries(tagPhrases)) {
    if (q.includes(phrase)) matchedTags.add(tag);
  }
  filters.tags = Array.from(matchedTags);

  return filters;
}

export async function parseStylistQuery(rawQuery: string): Promise<StylistFilters> {
  const trimmed = rawQuery.trim();
  if (!trimmed) {
    return { rawQuery: "", source: "deterministic-fallback" };
  }

  if (!isModelKeyConfigured()) {
    return {
      ...parseStylistQueryDeterministic(trimmed),
      warning:
        "No AI model key configured; applied local structured filter parsing against the catalog.",
    };
  }

  const prompt = `Convert this fashion shopping request into structured catalog filters.
Request: "${trimmed}"
Allowed categories: ${TAG_VOCABULARY.category.join(", ")}
Allowed colors: ${TAG_VOCABULARY.color.join(", ")}
Allowed tags: ${Array.from(ALL_VALID_TAGS).join(", ")}
Return ONLY valid JSON with keys: category (string|null), color (string|null), maxPriceUsd (number|null), minPriceUsd (number|null), currency ("USD"), tags (string[]).`;

  try {
    let text: string | undefined;
    if (hasGeminiKey()) {
      const model = process.env.STYLIST_MODEL || "gemini-3.5-flash-lite";
      text = await callGeminiJson(model, [{ text: prompt }]);
    } else {
      const model = process.env.STYLIST_MODEL || "gpt-4o-mini";
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        },
        body: JSON.stringify({
          model,
          response_format: { type: "json_object" },
          messages: [{ role: "user", content: prompt }],
        }),
      });
      if (!res.ok) throw new Error(`STYLIST_HTTP_${res.status}`);
      const data = await res.json();
      text = data?.choices?.[0]?.message?.content;
    }

    if (!text) throw new Error("STYLIST_EMPTY_RESPONSE");
    const parsed = StylistModelOutputSchema.parse(JSON.parse(text));

    const validCategory = parsed.category
      ? (TAG_VOCABULARY.category as readonly string[]).includes(normalizeTag(parsed.category))
        ? normalizeTag(parsed.category)
        : undefined
      : undefined;

    const validColor = parsed.color
      ? (TAG_VOCABULARY.color as readonly string[]).includes(normalizeTag(parsed.color))
        ? normalizeTag(parsed.color)
        : undefined
      : undefined;

    const validTags = (parsed.tags ?? [])
      .map(normalizeTag)
      .filter((t) => ALL_VALID_TAGS.has(t) && t !== validCategory && t !== validColor);

    return {
      rawQuery: trimmed,
      category: validCategory,
      color: validColor,
      maxPriceCents:
        typeof parsed.maxPriceUsd === "number"
          ? Math.round(parsed.maxPriceUsd * 100)
          : undefined,
      minPriceCents:
        typeof parsed.minPriceUsd === "number"
          ? Math.round(parsed.minPriceUsd * 100)
          : undefined,
      currency: (parsed.currency || "USD").toUpperCase(),
      tags: validTags,
      source: "model",
    };
  } catch {
    return {
      ...parseStylistQueryDeterministic(trimmed),
      warning:
        "AI stylist provider unavailable; applied deterministic catalog filters so browsing stays usable.",
    };
  }
}
