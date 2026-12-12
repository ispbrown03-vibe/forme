"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import React, { useEffect, useRef, useState } from "react";
import type { BoardTagSummary, TasteProfile } from "@/lib/types";

interface BoardOnboardingProps {
  initialName: string;
  initialProfile: TasteProfile;
  catalogBrands: string[];
  visionConfigured: boolean;
}

interface SelectedPhoto {
  id: string;
  file: File;
  previewUrl: string;
}

type WizardStep = 1 | 2 | 3;
type BudgetTierId = "under-50" | "50-150" | "150-plus" | "";

const MAX_FILES = 5;
const MAX_RAW_BYTES = 20 * 1024 * 1024; // Allow large raw iPhone screenshots; compressed to <500KB before upload
const MAX_COMPRESSED_BYTES = 500 * 1024;
const MAX_IMAGE_WIDTH = 800;

/**
 * Resizes an image via HTML Canvas to at most 800px wide and compresses it
 * to a JPEG File strictly under 500KB so mobile uploads stay fast and well
 * below Vercel's serverless payload limit.
 */
async function compressImageForUpload(file: File): Promise<File> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Could not decode "${file.name}".`));
      el.src = objectUrl;
    });

    const naturalW = img.naturalWidth || img.width;
    const naturalH = img.naturalHeight || img.height;
    let targetW = naturalW > MAX_IMAGE_WIDTH ? MAX_IMAGE_WIDTH : naturalW;
    let targetH = Math.max(1, Math.round((naturalH * targetW) / Math.max(1, naturalW)));

    const renderToJpeg = (w: number, h: number, quality: number): Promise<Blob> => {
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        return Promise.reject(new Error("Canvas 2D context unavailable."));
      }
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      return new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (blob) => {
            if (blob) resolve(blob);
            else reject(new Error("Image compression failed."));
          },
          "image/jpeg",
          quality
        );
      });
    };

    const qualities = [0.82, 0.72, 0.6, 0.48, 0.36];
    let bestBlob: Blob | null = null;

    for (const q of qualities) {
      const blob = await renderToJpeg(targetW, targetH, q);
      bestBlob = blob;
      if (blob.size <= MAX_COMPRESSED_BYTES) break;
    }

    // If still over 500KB (e.g. very tall stitched screenshot), scale down further
    while (bestBlob && bestBlob.size > MAX_COMPRESSED_BYTES && targetW > 320) {
      targetW = Math.round(targetW * 0.75);
      targetH = Math.max(1, Math.round(targetH * 0.75));
      bestBlob = await renderToJpeg(targetW, targetH, 0.55);
    }

    if (!bestBlob) {
      return file;
    }

    const baseName = file.name.replace(/\.[^.]+$/, "") || "look";
    return new File([bestBlob], `${baseName}.jpg`, { type: "image/jpeg" });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

const LETTER_SIZES = ["XS", "S", "M", "L", "XL"];
const NUMERIC_SIZES = ["0", "2", "4", "6", "8", "10", "12", "14", "16"];

const SHOE_SIZES = [
  "5",
  "5.5",
  "6",
  "6.5",
  "7",
  "7.5",
  "8",
  "8.5",
  "9",
  "9.5",
  "10",
  "10.5",
  "11",
  "12",
];

const BUDGET_TIERS: Array<{
  id: BudgetTierId;
  label: string;
  sublabel: string;
  minCents: number | null;
  maxCents: number | null;
}> = [
  {
    id: "under-50",
    label: "Under $50",
    sublabel: "Everyday finds",
    minCents: null,
    maxCents: 5000,
  },
  {
    id: "50-150",
    label: "$50–$150",
    sublabel: "Sweet spot",
    minCents: 5000,
    maxCents: 15000,
  },
  {
    id: "150-plus",
    label: "$150+",
    sublabel: "Investment pieces",
    minCents: 15000,
    maxCents: null,
  },
];

const CURATED_BRANDS = [
  "Zara",
  "Anthropologie",
  "Aritzia",
  "Lululemon",
  "Ralph Lauren",
  "Alo Yoga",
];

function inferBudgetTier(
  minCents: number | null | undefined,
  maxCents: number | null | undefined
): BudgetTierId {
  if (maxCents === 5000) return "under-50";
  if (maxCents === 15000) return "50-150";
  if (minCents === 15000 && !maxCents) return "150-plus";
  if (typeof maxCents === "number" && maxCents > 0) {
    if (maxCents <= 5000) return "under-50";
    if (maxCents <= 15000) return "50-150";
    return "150-plus";
  }
  return "";
}

function formatBrandDisplay(brand: string): string {
  const match = CURATED_BRANDS.find(
    (b) => b.toUpperCase() === brand.trim().toUpperCase()
  );
  if (match) return match;
  return brand
    .trim()
    .split(/\s+/)
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : ""))
    .join(" ");
}

export default function BoardOnboarding({
  initialProfile,
  visionConfigured,
}: BoardOnboardingProps) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [step, setStep] = useState<WizardStep>(1);

  // Step 1: Vibe (Photo upload only)
  const [photos, setPhotos] = useState<SelectedPhoto[]>([]);
  const [photosUsedCount, setPhotosUsedCount] = useState<number>(0);
  const [summary, setSummary] = useState<BoardTagSummary>(
    initialProfile.boardSummary
  );
  const [analyzing, setAnalyzing] = useState(false);

  // Step 2: Fit (Multi-select clothing sizes + shoe size dropdown)
  const [clothingSizes, setClothingSizes] = useState<string[]>(() => {
    if (
      Array.isArray(initialProfile.clothingSizes) &&
      initialProfile.clothingSizes.length > 0
    ) {
      return Array.from(
        new Set(
          initialProfile.clothingSizes
            .map((s) => s.trim().toUpperCase())
            .filter(Boolean)
        )
      );
    }
    return initialProfile.preferredSize
      ? [initialProfile.preferredSize.trim().toUpperCase()]
      : [];
  });
  const [shoeSize, setShoeSize] = useState<string>(initialProfile.shoeSize || "");

  // Step 3: Budget & Brands
  const [budgetTier, setBudgetTier] = useState<BudgetTierId>(() =>
    inferBudgetTier(initialProfile.minBudgetCents, initialProfile.maxBudgetCents)
  );
  const [favoredBrands, setFavoredBrands] = useState<string[]>(() =>
    Array.from(
      new Set(
        (initialProfile.favoredBrands || [])
          .map((b) => b.trim().toUpperCase())
          .filter(Boolean)
      )
    )
  );
  const [customBrandInput, setCustomBrandInput] = useState<string>("");

  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Clean up object URLs on unmount
  useEffect(() => {
    return () => {
      photos.forEach((p) => URL.revokeObjectURL(p.previewUrl));
    };
  }, [photos]);

  const openPhotoPicker = () => {
    fileInputRef.current?.click();
  };

  const onFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    setStatusMsg(null);
    const chosen = Array.from(e.target.files ?? []);
    if (chosen.length === 0) return;

    const combined = [...photos];
    for (const file of chosen) {
      if (combined.length >= MAX_FILES) {
        setError(`You can upload up to ${MAX_FILES} screenshots.`);
        break;
      }
      if (file.type && !file.type.startsWith("image/")) {
        setError(`"${file.name}" is not an image file.`);
        continue;
      }
      if (file.size > MAX_RAW_BYTES) {
        setError(`"${file.name}" exceeds the 20 MB limit.`);
        continue;
      }
      combined.push({
        id: `${file.name}-${file.size}-${Math.random().toString(36).slice(2, 7)}`,
        file,
        previewUrl: URL.createObjectURL(file),
      });
    }

    setPhotos(combined);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const removePhoto = (id: string) => {
    setPhotos((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
  };

  const analyzeSelectedPhotos = async (): Promise<boolean> => {
    if (photos.length === 0 || analyzing) return true;
    setAnalyzing(true);
    setError(null);
    setStatusMsg("Optimizing screenshots & reading your vibe...");

    try {
      const formData = new FormData();
      for (const item of photos) {
        const compressed = await compressImageForUpload(item.file);
        formData.append("images", compressed);
      }
      const res = await fetch("/api/onboarding/board", {
        method: "POST",
        body: formData,
      });
      const rawText = await res.text();
      let data: {
        error?: string;
        warning?: string;
        analyzedPhotoCount?: number;
        profile?: { boardSummary?: BoardTagSummary };
      } = {};
      try {
        data = rawText ? JSON.parse(rawText) : {};
      } catch {
        data = { error: `Server returned HTTP ${res.status}. Please retry.` };
      }
      if (!res.ok) {
        setError(data.error || `Could not analyze photos (HTTP ${res.status}). You can retry or continue.`);
        setStatusMsg(null);
        return false;
      }

      setSummary((prev) => ({
        style: Array.from(new Set([...prev.style, ...(data.profile?.boardSummary?.style || [])])),
        color: Array.from(new Set([...prev.color, ...(data.profile?.boardSummary?.color || [])])),
        category: Array.from(
          new Set([...prev.category, ...(data.profile?.boardSummary?.category || [])])
        ),
        silhouette: Array.from(
          new Set([...prev.silhouette, ...(data.profile?.boardSummary?.silhouette || [])])
        ),
      }));
      const count = data.analyzedPhotoCount || photos.length;
      setPhotosUsedCount((c) => c + count);
      photos.forEach((p) => URL.revokeObjectURL(p.previewUrl));
      setPhotos([]);
      setStatusMsg(
        data.warning ||
          `Extracted your vibe from ${count} look${count === 1 ? "" : "s"} (${visionConfigured ? "Gemini Vision" : "local"}).`
      );
      return true;
    } catch {
      setError("Network error while analyzing photos. Retry or continue to Fit.");
      setStatusMsg(null);
      return false;
    } finally {
      setAnalyzing(false);
    }
  };

  const handleNextFromVibe = async () => {
    setError(null);
    if (photos.length > 0) {
      await analyzeSelectedPhotos();
    }
    setStep(2);
  };

  const toggleClothingSize = (size: string) => {
    const normalized = size.trim().toUpperCase();
    setClothingSizes((prev) =>
      prev.includes(normalized)
        ? prev.filter((s) => s !== normalized)
        : [...prev, normalized]
    );
  };

  const toggleBrand = (brand: string) => {
    const normalized = brand.trim().toUpperCase();
    if (!normalized) return;
    setFavoredBrands((prev) =>
      prev.includes(normalized)
        ? prev.filter((b) => b !== normalized)
        : [...prev, normalized].slice(0, 30)
    );
  };

  const addCustomBrand = () => {
    const entries = customBrandInput
      .split(/[\n,]+/)
      .map((b) => b.trim().toUpperCase())
      .filter(Boolean);
    if (entries.length === 0) return;
    setFavoredBrands((prev) =>
      Array.from(new Set([...prev, ...entries])).slice(0, 30)
    );
    setCustomBrandInput("");
  };

  const handleFinish = async () => {
    setSaving(true);
    setError(null);

    const selectedTier = BUDGET_TIERS.find((t) => t.id === budgetTier);
    const minBudgetCents = selectedTier ? selectedTier.minCents : null;
    const maxBudgetCents = selectedTier ? selectedTier.maxCents : null;

    try {
      const res = await fetch("/api/onboarding/board", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save-tags",
          favoredBrands,
          clothingSizes,
          preferredSize: clothingSizes[0] || "",
          shoeSize,
          minBudgetCents,
          maxBudgetCents,
          summary,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not save your profile.");
        setSaving(false);
        return;
      }

      try {
        window.sessionStorage.removeItem(
          `dressvo:discover-session:${initialProfile.userId}`
        );
      } catch {
        // Ignore storage errors
      }
      router.push("/discover");
      router.refresh();
    } catch {
      setError("Network error saving your profile. Please try again.");
      setSaving(false);
    }
  };

  const handleSkip = async () => {
    await fetch("/api/onboarding/board", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "skip" }),
    });
    router.push("/discover");
    router.refresh();
  };

  const vibeTags = Array.from(
    new Set([...summary.style, ...summary.color, ...summary.silhouette])
  ).slice(0, 10);

  const stepMeta: Record<WizardStep, { num: string; title: string; subtitle: string }> = {
    1: {
      num: "STEP 1 OF 3 · VIBE",
      title: "SHOW US YOUR VIBE.",
      subtitle: "Upload screenshots of looks you love from Pinterest or Instagram.",
    },
    2: {
      num: "STEP 2 OF 3 · FIT",
      title: "PICK YOUR SIZES.",
      subtitle: "Tap every clothing size you wear so we match your fit.",
    },
    3: {
      num: "STEP 3 OF 3 · BUDGET & BRANDS",
      title: "SET YOUR RANGE.",
      subtitle: "Pick your target price range and favorite labels.",
    },
  };

  const currentMeta = stepMeta[step];

  return (
    <div className="viewport-shell">
      <main
        className="discovery-screen discovery-screen--scroll"
        aria-label="DRESSVO style onboarding"
      >
        <header className="site-bar">
          <Link href="/discover" className="wordmark">
            DRESSVO/
          </Link>
          <button type="button" onClick={handleSkip} className="saved-box">
            SKIP →
          </button>
        </header>

        {/* Progress Bar */}
        <div
          aria-label={`Onboarding step ${step} of 3`}
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(3, 1fr)",
            gap: 6,
            marginBottom: 14,
          }}
        >
          {([1, 2, 3] as WizardStep[]).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStep(s)}
              aria-label={`Go to step ${s}`}
              style={{
                height: 4,
                border: "none",
                padding: 0,
                cursor: "pointer",
                background: s <= step ? "var(--ink, #12151c)" : "rgba(18,21,28,0.14)",
                transition: "background 180ms ease",
              }}
            />
          ))}
        </div>

        <div className="intro-strip" style={{ marginBottom: 12 }}>
          <div>
            <p className="section-num">{currentMeta.num}</p>
            <h1 className="headline">{currentMeta.title}</h1>
            <p className="field-hint" style={{ marginTop: 6 }}>
              {currentMeta.subtitle}
            </p>
          </div>
        </div>

        <section className="swipe-window">
          <div className="window-bar">
            <span className="window-brand">
              <span className="sq-dot" aria-hidden="true" />
              {step === 1 ? "01 · VIBE" : step === 2 ? "02 · FIT" : "03 · BUDGET & BRANDS"}
            </span>
            <span>{step}/3</span>
          </div>

          <div className="window-body" style={{ gap: 16 }}>
            {error && (
              <div className="inline-notice inline-notice--error" role="alert">
                <span>{error}</span>
              </div>
            )}

            {statusMsg && !error && (
              <div className="inline-notice" role="status">
                <span>{statusMsg}</span>
              </div>
            )}

            {/* STEP 1: VIBE (Visual Inspiration — Photo Upload ONLY) */}
            {step === 1 && (
              <div className="field-group" style={{ gap: 12 }}>
                <input
                  ref={fileInputRef}
                  id="board-upload"
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={onFileSelect}
                  className="sr-only-input"
                />

                <button
                  type="button"
                  className="dressvo-btn dressvo-btn--solid"
                  onClick={openPhotoPicker}
                  style={{ minHeight: 52 }}
                >
                  UPLOAD LOOK SCREENSHOTS ({photos.length}/{MAX_FILES})
                </button>

                <p className="field-hint" style={{ margin: 0 }}>
                  Upload screenshots of looks you love from Pinterest or Instagram. Up to 5 photos — analyzed in memory and discarded right after.
                </p>

                {photos.length > 0 && (
                  <>
                    <div className="photo-thumb-grid" aria-label="Selected screenshots">
                      {photos.map((item) => (
                        <div key={item.id} className="photo-thumb-item">
                          <img
                            src={item.previewUrl}
                            alt={item.file.name}
                            className="photo-thumb-img"
                          />
                          <button
                            type="button"
                            className="photo-thumb-remove"
                            onClick={() => removePhoto(item.id)}
                            aria-label={`Remove ${item.file.name}`}
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                    <button
                      type="button"
                      className="dressvo-btn dressvo-btn--outline"
                      disabled={analyzing}
                      onClick={() => {
                        void analyzeSelectedPhotos();
                      }}
                    >
                      {analyzing
                        ? "ANALYZING YOUR VIBE..."
                        : `ANALYZE ${photos.length} PHOTO${photos.length === 1 ? "" : "S"} NOW`}
                    </button>
                  </>
                )}

                {(photosUsedCount > 0 || vibeTags.length > 0) && (
                  <div
                    style={{
                      border: "1px solid var(--line, rgba(18,21,28,0.12))",
                      padding: 12,
                      display: "grid",
                      gap: 8,
                    }}
                  >
                    <span className="section-num">
                      DETECTED VIBE {photosUsedCount > 0 ? `(${photosUsedCount} ANALYZED)` : ""}
                    </span>
                    <div className="tag-list">
                      {vibeTags.map((tag) => (
                        <span key={tag} className="tag-chip is-selected">
                          {tag.toUpperCase()}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div style={{ display: "grid", gap: 8, marginTop: 8 }}>
                  <button
                    type="button"
                    className="dressvo-btn dressvo-btn--solid"
                    disabled={analyzing}
                    onClick={handleNextFromVibe}
                  >
                    {analyzing
                      ? "READING PHOTOS..."
                      : photos.length > 0
                        ? "ANALYZE & CONTINUE TO FIT →"
                        : "NEXT: FIT →"}
                  </button>
                </div>
              </div>
            )}

            {/* STEP 2: FIT (Multi-select clothing sizes + Shoe size dropdown) */}
            {step === 2 && (
              <div style={{ display: "grid", gap: 18 }}>
                <div className="field-group">
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                    }}
                  >
                    <span className="field-label">
                      Clothing Sizes{" "}
                      {clothingSizes.length > 0
                        ? `(${clothingSizes.join(", ")})`
                        : "(Tap all that fit)"}
                    </span>
                    {clothingSizes.length > 0 && (
                      <button
                        type="button"
                        className="filter-clear-btn"
                        onClick={() => setClothingSizes([])}
                      >
                        CLEAR
                      </button>
                    )}
                  </div>

                  <div
                    role="group"
                    aria-label="Letter clothing sizes"
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(5, 1fr)",
                      gap: 8,
                    }}
                  >
                    {LETTER_SIZES.map((sz) => {
                      const active = clothingSizes.includes(sz);
                      return (
                        <button
                          key={sz}
                          type="button"
                          className={`tag-chip ${active ? "is-selected" : ""}`}
                          aria-pressed={active}
                          onClick={() => toggleClothingSize(sz)}
                          style={{
                            minHeight: 44,
                            justifyContent: "center",
                            fontWeight: active ? 700 : 500,
                          }}
                        >
                          {sz}
                        </button>
                      );
                    })}
                  </div>

                  <div
                    role="group"
                    aria-label="Numeric clothing sizes"
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(5, 1fr)",
                      gap: 8,
                      marginTop: 8,
                    }}
                  >
                    {NUMERIC_SIZES.map((sz) => {
                      const active = clothingSizes.includes(sz);
                      return (
                        <button
                          key={sz}
                          type="button"
                          className={`tag-chip ${active ? "is-selected" : ""}`}
                          aria-pressed={active}
                          onClick={() => toggleClothingSize(sz)}
                          style={{
                            minHeight: 44,
                            justifyContent: "center",
                            fontWeight: active ? 700 : 500,
                          }}
                        >
                          {sz}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="onboarding-shoe-size">
                    Shoe Size (US)
                  </label>
                  <select
                    id="onboarding-shoe-size"
                    className="dressvo-input"
                    value={shoeSize}
                    onChange={(e) => setShoeSize(e.target.value)}
                    style={{ minHeight: 46 }}
                  >
                    <option value="">Select shoe size (optional)</option>
                    {SHOE_SIZES.map((sz) => (
                      <option key={sz} value={sz}>
                        US {sz}
                      </option>
                    ))}
                  </select>
                </div>

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "1fr 2fr",
                    gap: 8,
                    marginTop: 4,
                  }}
                >
                  <button
                    type="button"
                    className="dressvo-btn dressvo-btn--outline"
                    onClick={() => setStep(1)}
                  >
                    ← BACK
                  </button>
                  <button
                    type="button"
                    className="dressvo-btn dressvo-btn--solid"
                    onClick={() => setStep(3)}
                  >
                    NEXT: BUDGET & BRANDS →
                  </button>
                </div>
              </div>
            )}

            {/* STEP 3: BUDGET & BRANDS */}
            {step === 3 && (
              <div style={{ display: "grid", gap: 18 }}>
                <div className="field-group">
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                    }}
                  >
                    <span className="field-label">Budget per item</span>
                    {budgetTier && (
                      <button
                        type="button"
                        className="filter-clear-btn"
                        onClick={() => setBudgetTier("")}
                      >
                        ANY PRICE
                      </button>
                    )}
                  </div>
                  <div
                    role="group"
                    aria-label="Budget range"
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(3, 1fr)",
                      gap: 8,
                    }}
                  >
                    {BUDGET_TIERS.map((tier) => {
                      const active = budgetTier === tier.id;
                      return (
                        <button
                          key={tier.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() =>
                            setBudgetTier(active ? "" : tier.id)
                          }
                          style={{
                            display: "flex",
                            flexDirection: "column",
                            alignItems: "center",
                            justifyContent: "center",
                            gap: 6,
                            minHeight: 68,
                            padding: "12px 6px",
                            border: active
                              ? "1.5px solid var(--ink, #12151c)"
                              : "1px solid var(--line, rgba(18,21,28,0.22))",
                            background: active ? "var(--ink, #12151c)" : "#ffffff",
                            color: active ? "#ffffff" : "var(--ink, #12151c)",
                            cursor: "pointer",
                            textAlign: "center",
                            fontFamily: "inherit",
                            transition: "background 140ms ease, color 140ms ease",
                          }}
                        >
                          <span
                            style={{
                              display: "block",
                              fontWeight: 700,
                              fontSize: 12,
                              lineHeight: 1.2,
                              letterSpacing: "0.04em",
                              textTransform: "uppercase",
                            }}
                          >
                            {tier.label}
                          </span>
                          <span
                            style={{
                              display: "block",
                              fontSize: 9.5,
                              lineHeight: 1.2,
                              letterSpacing: "0.03em",
                              textTransform: "uppercase",
                              opacity: active ? 0.85 : 0.68,
                            }}
                          >
                            {tier.sublabel}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="field-group">
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                    }}
                  >
                    <span className="field-label">
                      Favorite Brands ({favoredBrands.length} selected)
                    </span>
                    {favoredBrands.length > 0 && (
                      <button
                        type="button"
                        className="filter-clear-btn"
                        onClick={() => setFavoredBrands([])}
                      >
                        CLEAR
                      </button>
                    )}
                  </div>
                  <div
                    role="group"
                    aria-label="Curated favorite brands"
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(2, 1fr)",
                      gap: 8,
                    }}
                  >
                    {CURATED_BRANDS.map((brand) => {
                      const normalized = brand.toUpperCase();
                      const active = favoredBrands.includes(normalized);
                      return (
                        <button
                          key={brand}
                          type="button"
                          className={`tag-chip ${active ? "is-selected" : ""}`}
                          aria-pressed={active}
                          onClick={() => toggleBrand(brand)}
                          style={{
                            minHeight: 46,
                            justifyContent: "space-between",
                            padding: "0 12px",
                            fontWeight: active ? 700 : 500,
                          }}
                        >
                          <span>{brand}</span>
                          <span aria-hidden="true">{active ? "✓" : "+"}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Free-text custom brand input */}
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "1fr auto",
                      gap: 8,
                      marginTop: 8,
                    }}
                  >
                    <input
                      id="onboarding-custom-brand"
                      type="text"
                      className="dressvo-input"
                      placeholder="Add any brand (e.g. The Frankie Shop, Acne Studios)"
                      value={customBrandInput}
                      onChange={(e) => setCustomBrandInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addCustomBrand();
                        }
                      }}
                      style={{ minHeight: 44 }}
                    />
                    <button
                      type="button"
                      className="dressvo-btn dressvo-btn--outline"
                      onClick={addCustomBrand}
                      disabled={!customBrandInput.trim()}
                      style={{ minHeight: 44, padding: "0 16px", whiteSpace: "nowrap" }}
                    >
                      ADD
                    </button>
                  </div>

                  {/* Persistent Selected Brands List */}
                  {favoredBrands.length > 0 && (
                    <div
                      aria-label="Selected brands list"
                      style={{
                        marginTop: 8,
                        padding: "10px 12px",
                        border: "1px solid var(--line, rgba(18,21,28,0.12))",
                        display: "grid",
                        gap: 8,
                      }}
                    >
                      <span className="section-num">YOUR BRANDS</span>
                      <div className="tag-list">
                        {favoredBrands.map((brand) => (
                          <button
                            key={brand}
                            type="button"
                            className="tag-chip is-selected"
                            onClick={() => toggleBrand(brand)}
                            aria-label={`Remove ${formatBrandDisplay(brand)}`}
                          >
                            {formatBrandDisplay(brand)} ×
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "1fr 2fr",
                    gap: 8,
                    marginTop: 4,
                  }}
                >
                  <button
                    type="button"
                    className="dressvo-btn dressvo-btn--outline"
                    disabled={saving}
                    onClick={() => setStep(2)}
                  >
                    ← BACK
                  </button>
                  <button
                    type="button"
                    className="dressvo-btn dressvo-btn--solid"
                    disabled={saving}
                    onClick={handleFinish}
                  >
                    {saving ? "SAVING PROFILE..." : "START SWIPING →"}
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
