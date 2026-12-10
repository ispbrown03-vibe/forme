import { NextResponse } from "next/server";
import { z } from "zod";
import { analyzeBoardImages, isModelKeyConfigured, normalizeBoardSummary } from "@/lib/ai";
import { getCurrentUser } from "@/lib/auth";
import { getTasteProfile, saveTasteProfile } from "@/lib/store";

const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_FILES = 5;
const MAX_BYTES = 5 * 1024 * 1024; // 5 MB

const ActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("skip") }),
  z.object({ action: z.literal("clear") }),
  z.object({
    action: z.literal("save-tags"),
    summary: z.object({
      style: z.array(z.string()).default([]),
      color: z.array(z.string()).default([]),
      category: z.array(z.string()).default([]),
      silhouette: z.array(z.string()).default([]),
    }),
  }),
]);

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }
  const profile = await getTasteProfile(user.id);
  return NextResponse.json({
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

  // JSON control actions: skip, clear, or save edited tags
  if (contentType.includes("application/json")) {
    const body = await request.json().catch(() => null);
    const parsed = ActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid board action." }, { status: 400 });
    }

    if (parsed.data.action === "skip") {
      const existing = await getTasteProfile(user.id);
      const saved = await saveTasteProfile({
        ...existing,
        boardStatus: existing.boardStatus === "analyzed" ? "analyzed" : "skipped",
      });
      return NextResponse.json({ ok: true, profile: saved });
    }

    if (parsed.data.action === "clear") {
      const saved = await saveTasteProfile({
        userId: user.id,
        boardTags: {},
        boardSummary: { style: [], color: [], category: [], silhouette: [] },
        boardStatus: "none",
        updatedAt: new Date().toISOString(),
      });
      return NextResponse.json({ ok: true, profile: saved });
    }

    const { summary, boardTags } = normalizeBoardSummary(parsed.data.summary);
    const saved = await saveTasteProfile({
      userId: user.id,
      boardTags,
      boardSummary: summary,
      boardStatus: Object.keys(boardTags).length > 0 ? "analyzed" : "none",
      updatedAt: new Date().toISOString(),
    });
    return NextResponse.json({ ok: true, profile: saved });
  }

  // Multipart image upload (up to 5 JPEG/PNG/WebP images, max 5 MB each)
  if (contentType.includes("multipart/form-data")) {
    const buffers: Array<{ mimeType: string; buffer: Buffer }> = [];
    try {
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
        userId: user.id,
        boardTags: analyzed.boardTags,
        boardSummary: analyzed.summary,
        boardStatus: "analyzed",
        updatedAt: new Date().toISOString(),
      });

      return NextResponse.json({
        ok: true,
        provider: analyzed.provider,
        profile: saved,
      });
    } catch (err) {
      const code = err instanceof Error ? err.message : "VISION_ERROR";
      if (code === "VISION_MODEL_UNCONFIGURED") {
        return NextResponse.json(
          {
            error:
              "Vision model key is not configured on this server yet. You can select your style tags manually below or skip straight to swiping.",
            code,
          },
          { status: 503 }
        );
      }
      return NextResponse.json(
        {
          error:
            "Board analysis could not complete right now. Your uploaded images were discarded. Retry, pick tags manually, or skip to Discover.",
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
