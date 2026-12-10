import { NextResponse } from "next/server";
import { z } from "zod";
import { analyzeBoardImages, isModelKeyConfigured, normalizeBoardSummary } from "@/lib/ai";
import { getCurrentUser } from "@/lib/auth";
import { getTasteProfile, saveTasteProfile, updateUserName } from "@/lib/store";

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
    action: z.literal("save-tags"),
    name: z.string().trim().min(1).max(80).optional(),
    styleLean: z.enum(["feminine", "masculine", "both", ""]).optional(),
    favoredBrands: z.array(z.string().trim().min(1).max(80)).max(20).optional(),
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
          ).slice(0, 20)
        : existing.favoredBrands;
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

    const { summary, boardTags } = normalizeBoardSummary(parsed.data.summary);

    // Favored brand affinity (+2 per favored brand)
    for (const brand of favoredBrands) {
      boardTags[`brand:${brand.toLowerCase()}`] = 2;
    }

    // Subtle affinity nudge from masculine/feminine style lean using existing catalog vocabulary
    if (styleLean === "masculine") {
      boardTags["tailored"] = Math.max(boardTags["tailored"] ?? 0, 1.5);
      boardTags["boxy"] = Math.max(boardTags["boxy"] ?? 0, 1.5);
      boardTags["workwear"] = Math.max(boardTags["workwear"] ?? 0, 1);
    } else if (styleLean === "feminine") {
      boardTags["evening"] = Math.max(boardTags["evening"] ?? 0, 1.5);
      boardTags["column"] = Math.max(boardTags["column"] ?? 0, 1.5);
      boardTags["editorial"] = Math.max(boardTags["editorial"] ?? 0, 1);
    }

    const hasSignal =
      Object.keys(boardTags).length > 0 ||
      Boolean(styleLean) ||
      favoredBrands.length > 0 ||
      instagramLinks.length > 0 ||
      Boolean(pinterestUrl);

    const saved = await saveTasteProfile({
      userId: user.id,
      styleLean,
      favoredBrands,
      instagramLinks,
      pinterestUrl,
      boardTags,
      boardSummary: summary,
      boardStatus: hasSignal ? "analyzed" : "none",
      updatedAt: new Date().toISOString(),
    });
    return NextResponse.json({ ok: true, profile: saved });
  }

  // Multipart image upload (up to 5 JPEG/PNG/WebP images, max 5 MB each)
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
          { error: "Select 1 to 5 board screenshots or pin images before analyzing." },
          { status: 400 }
        );
      }
      if (files.length > MAX_FILES) {
        return NextResponse.json(
          { error: `Upload at most ${MAX_FILES} images at a time.` },
          { status: 400 }
        );
      }

      for (const file of files) {
        if (!ALLOWED_MIME.has(file.type)) {
          return NextResponse.json(
            {
              error: `Unsupported file type "${file.type || file.name}". Upload JPEG, PNG, or WebP images only.`,
            },
            { status: 400 }
          );
        }
        if (file.size > MAX_BYTES) {
          return NextResponse.json(
            {
              error: `"${file.name}" exceeds the 5 MB per-image limit. Choose a smaller screenshot.`,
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

      const analyzed = await analyzeBoardImages(buffers);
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
        warning: analyzed.warning,
        profile: saved,
      });
    } catch (err) {
      const code = err instanceof Error ? err.message : "VISION_ERROR";
      if (code === "VISION_MODEL_UNCONFIGURED") {
        return NextResponse.json(
          {
            error:
              "Vision model key is not configured on this server yet. Pick your colors and style preferences below or skip straight to swiping.",
            code,
          },
          { status: 503 }
        );
      }
      return NextResponse.json(
        {
          error:
            "Board analysis could not complete right now. Uploaded images were discarded. Retry, pick preferences below, or skip to Discover.",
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
