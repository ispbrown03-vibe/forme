"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import React, { useState } from "react";
import { TAG_VOCABULARY } from "@/lib/fixtures";
import type { BoardTagSummary, StyleLean, TasteProfile } from "@/lib/types";

interface BoardOnboardingProps {
  initialName: string;
  initialProfile: TasteProfile;
  visionConfigured: boolean;
}

const MAX_FILES = 5;
const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

const COLOR_SWATCHES: Record<string, string> = {
  black: "#12151C",
  navy: "#16234A",
  "ink-blue": "#1F3B68",
  charcoal: "#3C424D",
  grey: "#8F96A3",
  slate: "#6E7F9B",
  white: "#F7F9FD",
  cream: "#EAE4D7",
  espresso: "#3E2B24",
};

const SUGGESTED_BRANDS = [
  "COS",
  "LEMAIRE",
  "THE ROW",
  "TOTÊME",
  "OUR LEGACY",
  "ACNE STUDIOS",
  "KHAITE",
  "THE FRANKIE SHOP",
  "ST. AGNI",
  "VESPER LANE",
  "ATELIER SOREL",
  "MAISON KEHL",
  "WILFRED",
];

const LEAN_OPTIONS: Array<{ value: StyleLean; label: string }> = [
  { value: "feminine", label: "FEMININE" },
  { value: "masculine", label: "MASCULINE" },
  { value: "both", label: "BOTH / FLUID" },
];

export default function BoardOnboarding({
  initialName,
  initialProfile,
  visionConfigured,
}: BoardOnboardingProps) {
  const router = useRouter();
  const [name, setName] = useState(initialName);
  const [styleLean, setStyleLean] = useState<StyleLean>(
    initialProfile.styleLean || ""
  );
  const [favoredBrands, setFavoredBrands] = useState<string[]>(
    initialProfile.favoredBrands || []
  );
  const [customBrandInput, setCustomBrandInput] = useState("");
  const [instagramInput, setInstagramInput] = useState(
    (initialProfile.instagramLinks || []).join(", ")
  );
  const [pinterestUrl, setPinterestUrl] = useState(
    initialProfile.pinterestUrl || ""
  );

  const [files, setFiles] = useState<File[]>([]);
  const [summary, setSummary] = useState<BoardTagSummary>(
    initialProfile.boardSummary
  );
  const [boardStatus, setBoardStatus] = useState<TasteProfile["boardStatus"]>(
    initialProfile.boardStatus
  );
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [saving, setSaving] = useState(false);

  const onFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    setStatusMsg(null);
    const chosen = Array.from(e.target.files ?? []);
    if (chosen.length === 0) return;

    if (chosen.length > MAX_FILES) {
      setError(`Choose up to ${MAX_FILES} images (you selected ${chosen.length}).`);
      return;
    }

    for (const file of chosen) {
      if (!ALLOWED_TYPES.has(file.type)) {
        setError(`"${file.name}" is not JPEG, PNG, or WebP.`);
        return;
      }
      if (file.size > MAX_BYTES) {
        setError(`"${file.name}" exceeds the 5 MB limit.`);
        return;
      }
    }

    setFiles(chosen);
    setStatusMsg(
      `${chosen.length} image${chosen.length === 1 ? "" : "s"} ready. Click "Analyze Screenshots" to extract tags.`
    );
  };

  const handleAnalyze = async () => {
    if (files.length === 0 || analyzing) return;
    setAnalyzing(true);
    setError(null);
    setStatusMsg(
      "Analyzing screenshots in memory (uploads are discarded after extraction)..."
    );

    try {
      const formData = new FormData();
      for (const file of files) {
        formData.append("images", file);
      }
      const res = await fetch("/api/onboarding/board", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Analysis failed. Retry, edit tags below, or skip.");
        setStatusMsg(null);
        setAnalyzing(false);
        return;
      }

      setSummary(data.profile.boardSummary);
      setBoardStatus(data.profile.boardStatus);
      setFiles([]);
      setStatusMsg(
        data.warning ||
          "Screenshots analyzed and raw images discarded. Review your colors and tags below."
      );
    } catch {
      setError("Network error while analyzing screenshots. Retry or skip to Discover.");
      setStatusMsg(null);
    } finally {
      setAnalyzing(false);
    }
  };

  const toggleBrand = (brand: string) => {
    const normalized = brand.trim().toUpperCase();
    if (!normalized) return;
    setFavoredBrands((prev) =>
      prev.includes(normalized)
        ? prev.filter((b) => b !== normalized)
        : [...prev, normalized].slice(0, 20)
    );
  };

  const addCustomBrands = () => {
    const entries = customBrandInput
      .split(/[\n,]+/)
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    if (entries.length === 0) return;
    setFavoredBrands((prev) =>
      Array.from(new Set([...prev, ...entries])).slice(0, 20)
    );
    setCustomBrandInput("");
  };

  const toggleTag = (bucket: keyof BoardTagSummary, tag: string) => {
    setSummary((prev) => {
      const current = prev[bucket];
      const next = current.includes(tag)
        ? current.filter((t) => t !== tag)
        : [...current, tag];
      return { ...prev, [bucket]: next };
    });
  };

  const handleSaveProfile = async () => {
    setSaving(true);
    setError(null);
    const parsedInstagram = instagramInput
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 5);

    try {
      const res = await fetch("/api/onboarding/board", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save-tags",
          name: name.trim() || undefined,
          styleLean,
          favoredBrands,
          instagramLinks: parsedInstagram,
          pinterestUrl: pinterestUrl.trim(),
          summary,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not save your style profile.");
        setSaving(false);
        return;
      }
      setBoardStatus(data.profile.boardStatus);
      router.push("/discover");
      router.refresh();
    } catch {
      setError("Network error saving style profile.");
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

  const handleClearBoard = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/onboarding/board", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "clear" }),
      });
      if (res.ok) {
        setSummary({ style: [], color: [], category: [], silhouette: [] });
        setBoardStatus("none");
        setFiles([]);
        setStatusMsg("Board tags cleared. Your swipe history remains intact.");
      }
    } finally {
      setSaving(false);
    }
  };

  const totalTags =
    summary.style.length +
    summary.color.length +
    summary.category.length +
    summary.silhouette.length;

  return (
    <div className="viewport-shell">
      <main
        className="discovery-screen discovery-screen--scroll"
        aria-label="FORME style onboarding"
      >
        <header className="site-bar">
          <Link href="/discover" className="wordmark">
            FORME/
          </Link>
          <button type="button" onClick={handleSkip} className="saved-box">
            SKIP →
          </button>
        </header>

        <div className="intro-strip">
          <div>
            <p className="section-num">(01) STYLE PROFILE</p>
            <h1 className="headline">TEACH FORME YOUR EYE.</h1>
          </div>
        </div>

        <section className="swipe-window">
          <div className="window-bar">
            <span className="window-brand">
              <span className="sq-dot" aria-hidden="true" /> ONBOARDING
            </span>
            <span>{boardStatus === "analyzed" ? "SAVED" : "OPTIONAL"}</span>
          </div>

          <div className="window-body" style={{ gap: 14 }}>
            {error && (
              <div className="inline-notice inline-notice--error" role="alert">
                <span>{error}</span>
                {files.length > 0 && (
                  <button
                    type="button"
                    className="filter-clear-btn"
                    onClick={handleAnalyze}
                  >
                    RETRY
                  </button>
                )}
              </div>
            )}

            {statusMsg && !error && (
              <div className="inline-notice" role="status">
                <span>{statusMsg}</span>
              </div>
            )}

            {/* 1. Name */}
            <div className="field-group">
              <label className="field-label" htmlFor="onboarding-name">
                01 · Your Name
              </label>
              <input
                id="onboarding-name"
                type="text"
                className="forme-input"
                placeholder="Isabella"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            {/* 2. Masculine or Feminine Style */}
            <div className="field-group">
              <span className="field-label">02 · Style Direction</span>
              <div className="lean-grid" role="group" aria-label="Masculine or feminine style">
                {LEAN_OPTIONS.map((opt) => {
                  const active = styleLean === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      className={`lean-btn ${active ? "is-selected" : ""}`}
                      aria-pressed={active}
                      onClick={() =>
                        setStyleLean(active ? "" : opt.value)
                      }
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3. Favored Brands (suggestions + tell FORME custom brands) */}
            <div className="onboarding-divider">
              <span className="field-label">
                03 · Favored Brands ({favoredBrands.length})
              </span>
              <div className="tag-grid">
                {Array.from(new Set([...SUGGESTED_BRANDS, ...favoredBrands])).map(
                  (brand) => {
                    const selected = favoredBrands.includes(brand);
                    return (
                      <button
                        key={brand}
                        type="button"
                        className={`tag-chip ${selected ? "is-selected" : ""}`}
                        aria-pressed={selected}
                        onClick={() => toggleBrand(brand)}
                      >
                        {brand}
                      </button>
                    );
                  }
                )}
              </div>
              <div className="stylist-bar" style={{ marginBottom: 0 }}>
                <input
                  id="onboarding-custom-brand"
                  type="text"
                  className="stylist-input"
                  aria-label="Tell FORME your favorite brands"
                  placeholder="Add any brand (e.g. Studio Nicholson, Aritzia)"
                  value={customBrandInput}
                  onChange={(e) => setCustomBrandInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addCustomBrands();
                    }
                  }}
                />
                <button
                  type="button"
                  className="stylist-submit"
                  onClick={addCustomBrands}
                  disabled={!customBrandInput.trim()}
                >
                  ADD
                </button>
              </div>
              <p className="field-hint">
                Saved to your profile—FORME remembers your favored labels and ranks matching pieces higher.
              </p>
            </div>

            {/* 4. Colors */}
            <div className="field-group">
              <span className="field-label">
                04 · Colors You Wear ({summary.color.length})
              </span>
              <div className="tag-grid">
                {TAG_VOCABULARY.color.map((color) => {
                  const selected = summary.color.includes(color);
                  return (
                    <button
                      key={color}
                      type="button"
                      className={`tag-chip tag-chip--swatch ${selected ? "is-selected" : ""}`}
                      aria-pressed={selected}
                      onClick={() => toggleTag("color", color)}
                    >
                      <span
                        className="swatch-dot"
                        style={{ backgroundColor: COLOR_SWATCHES[color] || "#8F96A3" }}
                        aria-hidden="true"
                      />
                      <span>{color.replace("-", " ")}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 4. Style Inspirations: Instagram + Pinterest Link + Screenshots */}
            <div className="onboarding-divider">
              <span className="field-label">04 · Style Inspirations</span>

              <div className="field-group">
                <label className="section-num" htmlFor="onboarding-ig">
                  Instagram handles or links (optional)
                </label>
                <input
                  id="onboarding-ig"
                  type="text"
                  className="forme-input"
                  placeholder="@thefrankieshop, https://instagram.com/..."
                  value={instagramInput}
                  onChange={(e) => setInstagramInput(e.target.value)}
                />
                <p className="field-hint">
                  Saved to your profile. Because Instagram blocks automated reading, upload screenshots below if you want AI tag extraction.
                </p>
              </div>

              <div className="field-group">
                <label className="section-num" htmlFor="onboarding-pin-url">
                  Pinterest board link (optional)
                </label>
                <input
                  id="onboarding-pin-url"
                  type="url"
                  className="forme-input"
                  placeholder="https://pinterest.com/username/board-name"
                  value={pinterestUrl}
                  onChange={(e) => setPinterestUrl(e.target.value)}
                />
              </div>

              <div className="field-group">
                <label className="section-num" htmlFor="board-upload">
                  Upload board screenshots or saved pins (up to 5 · JPEG, PNG, WebP · 5 MB max)
                </label>
                <input
                  id="board-upload"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  onChange={onFileSelect}
                  className="forme-input"
                  style={{ paddingTop: 8, height: "auto", paddingBottom: 8 }}
                />
                {!visionConfigured && (
                  <p className="field-hint">
                    Vision API key not connected locally yet—your links, colors, and tags below still save and rank your deck immediately.
                  </p>
                )}
              </div>

              {files.length > 0 && (
                <button
                  type="button"
                  className="forme-btn forme-btn--solid"
                  disabled={analyzing}
                  onClick={handleAnalyze}
                >
                  {analyzing
                    ? "ANALYZING SCREENSHOTS..."
                    : `ANALYZE SCREENSHOTS (${files.length}) →`}
                </button>
              )}
            </div>

            {/* 5. Optional Fine-Tune Tags */}
            <div className="onboarding-divider">
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <span className="field-label">
                  05 · Style &amp; Silhouette Tags ({totalTags})
                </span>
                {totalTags > 0 && (
                  <button
                    type="button"
                    className="filter-clear-btn"
                    onClick={handleClearBoard}
                    disabled={saving}
                  >
                    CLEAR TAGS
                  </button>
                )}
              </div>

              {(["style", "category", "silhouette"] as const).map((bucket) => (
                <div key={bucket} className="field-group">
                  <span className="section-num">{bucket}</span>
                  <div className="tag-grid">
                    {TAG_VOCABULARY[bucket].map((tag) => {
                      const selected = summary[bucket].includes(tag);
                      return (
                        <button
                          key={tag}
                          type="button"
                          className={`tag-chip ${selected ? "is-selected" : ""}`}
                          aria-pressed={selected}
                          onClick={() => toggleTag(bucket, tag)}
                        >
                          {tag.replace("-", " ")}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div className="summary-controls">
              <button
                type="button"
                className="forme-btn forme-btn--outline"
                onClick={handleSkip}
              >
                SKIP
              </button>
              <button
                type="button"
                className="forme-btn forme-btn--solid"
                disabled={saving}
                onClick={handleSaveProfile}
              >
                {saving ? "SAVING..." : "SAVE & START SWIPING →"}
              </button>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
