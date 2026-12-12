import { NextResponse } from "next/server";
import { z } from "zod";
import { analyzeBoardImages, isModelKeyConfigured, normalizeBoardSummary } from "@/lib/ai";
import { getCurrentUser } from "@/lib/auth";
import {
  getTasteProfile,
  recordAnalyticsEvent,
  saveTasteProfile,
  updateUserName,
} from "@/lib/store";

export const maxDuration = 60;

const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_FILES = 5;
const MAX_BYTES = 5 * 1024 * 1024; // 5 MB

const SummarySchema = z.object({
  style: z.array(z.string()).default([]),
  color: z.array(z.string()).default([]),
  category: z.array(z.string()).default([]),
  silhouette: z.array(z.string()).default([]),
});

const ActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("skip") }),
  z.object({ action: z.literal("clear") }),
  z.object({
    action: z.literal("check-links"),
    pinterestUrl: z.string().trim().max(300).optional(),
    instagramLinks: z.array(z.string().trim().max(240)).max(5).optional(),
  }),
  z.object({
    action: z.literal("save-tags"),
    name: z.string().trim().min(1).max(80).optional(),
    styleLean: z.enum(["feminine", "masculine", "both", ""]).optional(),
    favoredBrands: z.array(z.string().trim().min(1).max(80)).max(30).optional(),
    preferredSize: z.string().trim().max(20).optional(),
    clothingSizes: z.array(z.string().trim().min(1).max(12)).max(20).optional(),
    shoeSize: z.string().trim().max(16).optional(),
    preferredSeason: z.enum(["winter", "spring", "summer", "fall", ""]).optional(),
    minBudgetCents: z.number().int().min(100).max(5000000).nullable().optional(),
    maxBudgetCents: z.number().int().min(100).max(5000000).nullable().optional(),
    preferFastDelivery: z.boolean().optional(),
    deliveryZip: z.string().trim().max(10).optional(),
    instagramLinks: z.array(z.string().trim().max(240)).max(5).optional(),
    pinterestUrl: z.string().trim().max(300).optional(),
    summary: SummarySchema,
  }),
]);

function normalizeInstagramEntry(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  if (s.startsWith("@")) {
    const handle = s.slice(1).replace(/[^a-zA-Z0-9._]/g, "");
    return handle ? `https://instagram.com/${handle}` : null;
  }
  if (/^[a-zA-Z0-9._]{2,30}$/.test(s)) {
    return `https://instagram.com/${s}`;
  }
  try {
    const url = new URL(s.startsWith("http") ? s : `https://${s}`);
    if (url.protocol === "https:" || url.protocol === "http:") {
      return url.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function normalizeOptionalUrl(raw?: string): string {
  const s = (raw || "").trim();
  if (!s) return "";
  try {
    const url = new URL(s.startsWith("http") ? s : `https://${s}`);
    if (url.protocol === "https:" || url.protocol === "http:") {
      return url.toString();
    }
  } catch {
    return "";
  }
  return "";
}

async function probeExternalLink(url: string, kind: "pinterest" | "instagram"): Promise<{
  url: string;
  readable: boolean;
  reason: string;
}> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36",
      },
      redirect: "follow",
      signal: controller.signal,
    });
    const html = (await res.text()).slice(0, 40000);
    const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
    const ogImageMatch = html.match(/property=["']og:image["'][^>]*content=["']([^"']+)["']/i);
    const title = titleMatch?.[1]?.trim() || "";

    if (kind === "instagram") {
      return {
        url,
        readable: false,
        reason:
          "Instagram blocks automated reading of posts—saved for reference only. Use Choose photos to upload screenshots.",
      };
    }

    // Pinterest returns a client-rendered JS shell without pin imagery for unauthenticated fetches
    const hasBoardContent =
      Boolean(ogImageMatch?.[1]) &&
      title.length > 0 &&
      !/^pinterest$/i.test(title) &&
      !/log in|sign in/i.test(title);

    if (!hasBoardContent) {
      return {
        url,
        readable: false,
        reason:
          "Pinterest board links do not expose pin images to automated readers—saved for reference. Use Choose photos to upload board screenshots.",
      };
    }

    return {
      url,
      readable: true,
      reason: `Read public board metadata ("${title.slice(0, 60)}"). Upload screenshots with Choose photos for full visual analysis.`,
    };
  } catch {
    return {
      url,
      readable: false,
      reason:
        kind === "pinterest"
          ? "Could not fetch Pinterest link—saved for reference. Use Choose photos to upload board screenshots."
          : "Could not fetch Instagram link—saved for reference. Use Choose photos to upload outfit screenshots.",
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }
  const profile = await getTasteProfile(user.id);
  return NextResponse.json({
    user,
    profile,
    visionConfigured: isModelKeyConfigured(),
  });
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }

  const contentType = request.headers.get("content-type") || "";

  if (contentType.includes("application/json")) {
    const body = await request.json().catch(() => null);
    const parsed = ActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid onboarding payload." }, { status: 400 });
    }

    const existing = await getTasteProfile(user.id);

    if (parsed.data.action === "skip") {
      const saved = await saveTasteProfile({
        ...existing,
        boardStatus: existing.boardStatus === "analyzed" ? "analyzed" : "skipped",
      });
      return NextResponse.json({ ok: true, profile: saved });
    }

    if (parsed.data.action === "clear") {
      const saved = await saveTasteProfile({
        ...existing,
        boardTags: {},
        boardSummary: { style: [], color: [], category: [], silhouette: [] },
        boardStatus: "none",
        updatedAt: new Date().toISOString(),
      });
      return NextResponse.json({ ok: true, profile: saved });
    }

    if (parsed.data.action === "check-links") {
      const pinUrl = normalizeOptionalUrl(parsed.data.pinterestUrl);
      const igLinks = (parsed.data.instagramLinks ?? [])
        .map(normalizeInstagramEntry)
        .filter((v): v is string => Boolean(v));

      const [pinterest, instagram] = await Promise.all([
        pinUrl ? probeExternalLink(pinUrl, "pinterest") : Promise.resolve(null),
        igLinks[0] ? probeExternalLink(igLinks[0], "instagram") : Promise.resolve(null),
      ]);

      return NextResponse.json({
        ok: true,
        sources: { pinterest, instagram },
      });
    }

    if (parsed.data.name) {
      await updateUserName(user.id, parsed.data.name);
    }

    const styleLean = parsed.data.styleLean ?? existing.styleLean;
    const favoredBrands =
      parsed.data.favoredBrands !== undefined
        ? Array.from(
            new Set(
              parsed.data.favoredBrands
                .map((b) => b.trim().toUpperCase())
                .filter(Boolean)
            )
          ).slice(0, 30)
        : existing.favoredBrands;
    const clothingSizes =
      parsed.data.clothingSizes !== undefined
        ? Array.from(
            new Set(
              parsed.data.clothingSizes
                .map((s) => s.trim().toUpperCase())
                .filter(Boolean)
            )
          ).slice(0, 20)
        : parsed.data.preferredSize !== undefined
          ? parsed.data.preferredSize.trim()
            ? [parsed.data.preferredSize.trim().toUpperCase()]
            : []
          : existing.clothingSizes ?? (existing.preferredSize ? [existing.preferredSize] : []);
    const preferredSize = clothingSizes[0] || "";
    const shoeSize =
      parsed.data.shoeSize !== undefined
        ? parsed.data.shoeSize.trim().slice(0, 16)
        : existing.shoeSize || "";
    const preferredSeason =
      parsed.data.preferredSeason !== undefined
        ? parsed.data.preferredSeason
        : existing.preferredSeason;
    const minBudgetCents =
      parsed.data.minBudgetCents !== undefined
        ? parsed.data.minBudgetCents
        : (existing.minBudgetCents ?? null);
    const maxBudgetCents =
      parsed.data.maxBudgetCents !== undefined
        ? parsed.data.maxBudgetCents
        : existing.maxBudgetCents;
    const preferFastDelivery =
      parsed.data.preferFastDelivery !== undefined
        ? parsed.data.preferFastDelivery
        : Boolean(existing.preferFastDelivery);
    const deliveryZip =
      parsed.data.deliveryZip !== undefined
        ? parsed.data.deliveryZip.replace(/[^0-9-]/g, "").slice(0, 10)
        : existing.deliveryZip || "";
    const instagramLinks =
      parsed.data.instagramLinks !== undefined
        ? parsed.data.instagramLinks
            .map(normalizeInstagramEntry)
            .filter((v): v is string => Boolean(v))
        : existing.instagramLinks;
    const pinterestUrl =
      parsed.data.pinterestUrl !== undefined
        ? normalizeOptionalUrl(parsed.data.pinterestUrl)
        : existing.pinterestUrl;

    const { summary, boardTags } = normalizeBoardSummary(parsed.data.summary, true);

    for (const brand of favoredBrands) {
      boardTags[`brand:${brand.toLowerCase()}`] = 2;
    }

    if (styleLean === "masculine") {
      boardTags["tailored"] = Math.max(boardTags["tailored"] ?? 0, 1.5);
      boardTags["boxy"] = Math.max(boardTags["boxy"] ?? 0, 1.5);
      boardTags["workwear"] = Math.max(boardTags["workwear"] ?? 0, 1.5);
    } else if (styleLean === "feminine") {
      boardTags["romantic"] = Math.max(boardTags["romantic"] ?? 0, 1.5);
      boardTags["evening"] = Math.max(boardTags["evening"] ?? 0, 1.25);
      boardTags["draped"] = Math.max(boardTags["draped"] ?? 0, 1.25);
    }

    const hasSignal =
      Object.keys(boardTags).length > 0 ||
      Boolean(styleLean) ||
      favoredBrands.length > 0 ||
      clothingSizes.length > 0 ||
      Boolean(shoeSize) ||
      Boolean(minBudgetCents) ||
      Boolean(maxBudgetCents);

    const saved = await saveTasteProfile({
      userId: user.id,
      styleLean,
      favoredBrands,
      preferredSize,
      clothingSizes,
      shoeSize,
      preferredSeason,
      minBudgetCents,
      maxBudgetCents,
      preferFastDelivery,
      deliveryZip,
      feedbackDismissedAt: existing.feedbackDismissedAt ?? null,
      instagramLinks,
      pinterestUrl,
      boardTags,
      boardSummary: summary,
      boardStatus: hasSignal ? "analyzed" : "none",
      updatedAt: new Date().toISOString(),
    });
    if (hasSignal) {
      await recordAnalyticsEvent({
        userId: user.id,
        eventName: "onboarding_completed",
      });
    }
    return NextResponse.json({ ok: true, profile: saved });
  }

  // Multipart image upload ("Choose photos" — up to 5 JPEG/PNG/WebP images, max 5 MB each)
  if (contentType.includes("multipart/form-data")) {
    const buffers: Array<{ mimeType: string; buffer: Buffer }> = [];
    try {
      const existing = await getTasteProfile(user.id);
      const formData = await request.formData();
      const files = formData
        .getAll("images")
        .filter((entry): entry is File => entry instanceof File && entry.size > 0);

      if (files.length === 0) {
        return NextResponse.json(
          { error: "Choose 1 to 5 photos from your library before analyzing." },
          { status: 400 }
        );
      }
      if (files.length > MAX_FILES) {
        return NextResponse.json(
          { error: `Upload at most ${MAX_FILES} photos at a time.` },
          { status: 400 }
        );
      }

      for (const file of files) {
        if (!ALLOWED_MIME.has(file.type)) {
          return NextResponse.json(
            {
              error: `Unsupported file type "${file.type || file.name}". Upload JPEG, PNG, or WebP photos only.`,
            },
            { status: 400 }
          );
        }
        if (file.size > MAX_BYTES) {
          return NextResponse.json(
            {
              error: `"${file.name}" exceeds the 5 MB per-photo limit. Choose a smaller image.`,
            },
            { status: 400 }
          );
        }
        const arrayBuf = await file.arrayBuffer();
        buffers.push({
          mimeType: file.type,
          buffer: Buffer.from(arrayBuf),
        });
      }

      const totalBytes = buffers.reduce((sum, b) => sum + b.buffer.length, 0);
      console.info(
        `[onboarding/board] Analyzing ${buffers.length} image(s), totalBytes=${totalBytes}, userId=${user.id}`
      );

      const analyzed = await analyzeBoardImages(buffers);
      console.info(
        `[onboarding/board] Analysis succeeded via provider=${analyzed.provider}, tags=${Object.keys(analyzed.boardTags).length}`
      );
      const saved = await saveTasteProfile({
        ...existing,
        userId: user.id,
        boardTags: analyzed.boardTags,
        boardSummary: analyzed.summary,
        boardStatus: "analyzed",
        updatedAt: new Date().toISOString(),
      });

      return NextResponse.json({
        ok: true,
        provider: analyzed.provider,
        analyzedPhotoCount: files.length,
        warning: analyzed.warning,
        profile: saved,
      });
    } catch (err) {
      const code = err instanceof Error ? err.message : "VISION_ERROR";
      console.error("[onboarding/board] Photo analysis failed:", {
        userId: user.id,
        imageCount: buffers.length,
        totalBytes: buffers.reduce((sum, b) => sum + b.buffer.length, 0),
        error: code,
        stack: err instanceof Error ? err.stack : undefined,
      });
      if (code === "VISION_MODEL_UNCONFIGURED") {
        return NextResponse.json(
          {
            error:
              "Vision model key is not configured on this server yet. Pick your preferences below or skip straight to swiping.",
            code,
          },
          { status: 503 }
        );
      }
      return NextResponse.json(
        {
          error:
            "Photo analysis could not complete right now. Uploaded images were discarded. Retry, pick preferences below, or skip to Discover.",
          code,
        },
        { status: 502 }
      );
    } finally {
      for (const item of buffers) {
        item.buffer.fill(0);
      }
    }
  }

  return NextResponse.json({ error: "Unsupported Content-Type." }, { status: 415 });
}
