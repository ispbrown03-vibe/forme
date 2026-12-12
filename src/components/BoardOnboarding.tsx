"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import React, { useEffect, useRef, useState } from "react";
import { TAG_VOCABULARY, normalizeTag } from "@/lib/fixtures";
import type { BoardTagSummary, SeasonOption, StyleLean, TasteProfile } from "@/lib/types";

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

interface LinkStatus {
  url: string;
  readable: boolean;
  reason: string;
}

const MAX_FILES = 5;
const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

const COLOR_SWATCHES: Record<string, string> = {
  black: "#12151C",
  white: "#F7F9FD",
  cream: "#EAE4D7",
  grey: "#8F96A3",
  charcoal: "#3C424D",
  navy: "#16234A",
  "ink-blue": "#1F3B68",
  espresso: "#3E2B24",
  tan: "#C2A178",
  olive: "#5C6441",
  sage: "#93A68B",
  red: "#C92A2A",
  burgundy: "#6E1E2B",
  pink: "#E68AA4",
  coral: "#E26D5A",
  yellow: "#E6C65C",
  cobalt: "#2353B5",
  lavender: "#A995C9",
  denim: "#4C6A92",
  metallic: "#B7BEC9",
};

const INSPIRATION_BRANDS = [
  "COS",
  "LEMAIRE",
  "THE ROW",
  "TOTÊME",
  "OUR LEGACY",
  "ACNE STUDIOS",
  "KHAITE",
  "REFORMATION",
  "FREE PEOPLE",
  "DÔEN",
  "ARITZIA",
  "CARHARTT WIP",
  "AIMÉ LEON DORE",
  "SEZANE",
  "GANNI",
];

const LEAN_OPTIONS: Array<{ value: StyleLean; label: string }> = [
  { value: "feminine", label: "FEMININE" },
  { value: "masculine", label: "MASCULINE" },
  { value: "both", label: "BOTH / FLUID" },
];

const SIZE_OPTIONS = [
  "XXS",
  "XS",
  "S",
  "M",
  "L",
  "XL",
  "XXL",
  "1X",
  "2X",
  "3X",
  "0",
  "2",
  "4",
  "6",
  "8",
  "10",
  "12",
  "14",
  "16",
  "18",
  "20",
];

const BUDGET_PRESETS: Array<{ label: string; cents: number }> = [
  { label: "UNDER $100", cents: 10000 },
  { label: "UNDER $150", cents: 15000 },
  { label: "UNDER $250", cents: 25000 },
];

const SEASON_OPTIONS: Array<{ value: SeasonOption; label: string }> = [
  { value: "", label: "AUTO (CURRENT)" },
  { value: "winter", label: "WINTER" },
  { value: "spring", label: "SPRING" },
  { value: "summer", label: "SUMMER" },
  { value: "fall", label: "FALL" },
];

export default function BoardOnboarding({
  initialName,
  initialProfile,
  catalogBrands,
  visionConfigured,
}: BoardOnboardingProps) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [name, setName] = useState(initialName);
  const [styleLean, setStyleLean] = useState<StyleLean>(
    initialProfile.styleLean || ""
  );
  const [favoredBrands, setFavoredBrands] = useState<string[]>(
    initialProfile.favoredBrands || []
  );
  const [preferredSize, setPreferredSize] = useState<string>(
    initialProfile.preferredSize || ""
  );
  const [preferredSeason, setPreferredSeason] = useState<SeasonOption>(
    initialProfile.preferredSeason || ""
  );
  const [preferFastDelivery, setPreferFastDelivery] = useState<boolean>(
    Boolean(initialProfile.preferFastDelivery)
  );
  const [deliveryZip, setDeliveryZip] = useState<string>(
    initialProfile.deliveryZip || ""
  );
  const [budgetDollars, setBudgetDollars] = useState<string>(
    initialProfile.maxBudgetCents
      ? String(Math.round(initialProfile.maxBudgetCents / 100))
      : ""
  );
  const [customBudgetMode, setCustomBudgetMode] = useState<boolean>(() => {
    const d = initialProfile.maxBudgetCents
      ? String(Math.round(initialProfile.maxBudgetCents / 100))
      : "";
    return Boolean(d) && !["100", "150", "250"].includes(d);
  });
  const [brandSearch, setBrandSearch] = useState("");
  const [customBrandInput, setCustomBrandInput] = useState("");

  const [photos, setPhotos] = useState<SelectedPhoto[]>([]);
  const [photosUsedCount, setPhotosUsedCount] = useState<number>(0);
  const [instagramInput, setInstagramInput] = useState(
    (initialProfile.instagramLinks || []).join(", ")
  );
  const [pinterestUrl, setPinterestUrl] = useState(
    initialProfile.pinterestUrl || ""
  );
  const [linkCheckLoading, setLinkCheckLoading] = useState(false);
  const [linkReport, setLinkReport] = useState<{
    pinterest: LinkStatus | null;
    instagram: LinkStatus | null;
  } | null>(null);

  const [summary, setSummary] = useState<BoardTagSummary>(
    initialProfile.boardSummary
  );
  const [customInputs, setCustomInputs] = useState<Record<keyof BoardTagSummary, string>>({
    color: "",
    style: "",
    category: "",
    silhouette: "",
  });

  const [boardStatus, setBoardStatus] = useState<TasteProfile["boardStatus"]>(
    initialProfile.boardStatus
  );
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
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
        setError(`You can select up to ${MAX_FILES} photos at a time.`);
        break;
      }
      if (!ALLOWED_TYPES.has(file.type)) {
        setError(`"${file.name}" is not JPEG, PNG, or WebP.`);
        continue;
      }
      if (file.size > MAX_BYTES) {
        setError(`"${file.name}" exceeds the 5 MB limit.`);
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

  const handleAnalyzePhotos = async () => {
    if (photos.length === 0 || analyzing) return;
    setAnalyzing(true);
    setError(null);
    setStatusMsg("Analyzing selected photos in memory (discarded right after)...");

    try {
      const formData = new FormData();
      for (const item of photos) {
        formData.append("images", item.file);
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

      setSummary((prev) => ({
        style: Array.from(new Set([...prev.style, ...data.profile.boardSummary.style])),
        color: Array.from(new Set([...prev.color, ...data.profile.boardSummary.color])),
        category: Array.from(
          new Set([...prev.category, ...data.profile.boardSummary.category])
        ),
        silhouette: Array.from(
          new Set([...prev.silhouette, ...data.profile.boardSummary.silhouette])
        ),
      }));
      setBoardStatus(data.profile.boardStatus);
      setPhotosUsedCount(data.analyzedPhotoCount || photos.length);
      photos.forEach((p) => URL.revokeObjectURL(p.previewUrl));
      setPhotos([]);
      setStatusMsg(
        data.warning ||
          `Analyzed ${data.analyzedPhotoCount || 1} photo(s) via ${data.provider === "gemini" ? "Gemini Vision" : data.provider} and discarded raw files.`
      );
    } catch {
      setError("Network error while analyzing photos. Retry or edit tags below.");
      setStatusMsg(null);
    } finally {
      setAnalyzing(false);
    }
  };

  const handleCheckLinks = async () => {
    const igList = instagramInput
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 5);
    if (!pinterestUrl.trim() && igList.length === 0) return;

    setLinkCheckLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/onboarding/board", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "check-links",
          pinterestUrl: pinterestUrl.trim(),
          instagramLinks: igList,
        }),
      });
      const data = await res.json();
      if (res.ok && data.sources) {
        setLinkReport(data.sources);
      }
    } finally {
      setLinkCheckLoading(false);
    }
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

  const addCustomBrands = () => {
    const entries = customBrandInput
      .split(/[\n,]+/)
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    if (entries.length === 0) return;
    setFavoredBrands((prev) =>
      Array.from(new Set([...prev, ...entries])).slice(0, 30)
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

  const addCustomTag = (bucket: keyof BoardTagSummary) => {
    const clean = normalizeTag(customInputs[bucket]);
    if (!clean) return;
    setSummary((prev) => ({
      ...prev,
      [bucket]: prev[bucket].includes(clean)
        ? prev[bucket]
        : [...prev[bucket], clean].slice(0, 12),
    }));
    setCustomInputs((prev) => ({ ...prev, [bucket]: "" }));
  };

  const handleSaveProfile = async () => {
    setSaving(true);
    setError(null);
    const parsedInstagram = instagramInput
      .split(/[\n,]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 5);

    const parsedBudgetNum = Number(budgetDollars.replace(/[^0-9.]/g, ""));
    const maxBudgetCents =
      budgetDollars.trim() && Number.isFinite(parsedBudgetNum) && parsedBudgetNum >= 1
        ? Math.round(parsedBudgetNum * 100)
        : null;

    try {
      const res = await fetch("/api/onboarding/board", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save-tags",
          name: name.trim() || undefined,
          styleLean,
          favoredBrands,
          preferredSize: preferredSize.trim(),
          preferredSeason,
          maxBudgetCents,
          preferFastDelivery,
          deliveryZip: preferFastDelivery ? deliveryZip.trim() : "",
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
      try {
        window.sessionStorage.removeItem(`dressvo:discover-session:${initialProfile.userId}`);
      } catch {
        // Ignore
      }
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
        setPhotosUsedCount(0);
        setStatusMsg("Board tags cleared. Your swipe history remains intact.");
      }
    } finally {
      setSaving(false);
    }
  };

  const catalogBrandSet = new Set(catalogBrands);
  const allBrands = Array.from(
    new Set([...catalogBrands, ...INSPIRATION_BRANDS, ...favoredBrands])
  );
  const filteredBrands = allBrands.filter((b) =>
    b.toLowerCase().includes(brandSearch.trim().toLowerCase())
  );

  const totalTags =
    summary.style.length +
    summary.color.length +
    summary.category.length +
    summary.silhouette.length;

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

        <div className="intro-strip">
          <div>
            <p className="section-num">(01) STYLE PROFILE</p>
            <h1 className="headline">TEACH DRESSVO YOUR EYE.</h1>
          </div>
        </div>

        <section className="swipe-window">
          <div className="window-bar">
            <span className="window-brand">
              <span className="sq-dot" aria-hidden="true" /> ONBOARDING
            </span>
            <span>{boardStatus === "analyzed" ? "SAVED" : "EDITABLE ANYTIME"}</span>
          </div>

          <div className="window-body" style={{ gap: 14 }}>
            {error && (
              <div className="inline-notice inline-notice--error" role="alert">
                <span>{error}</span>
                {photos.length > 0 && (
                  <button
                    type="button"
                    className="filter-clear-btn"
                    onClick={handleAnalyzePhotos}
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

            {/* 01 · Choose Photos (Main Visual Input on Mobile) */}
            <div className="field-group">
              <span className="field-label">01 · Visual Inspiration (Main Input)</span>
              <p className="field-hint">
                Select Pinterest screenshots, saved pins, or outfit photos from your photo library (up to 5 photos, 5 MB each). Analyzed in memory and discarded right after.
              </p>

              <input
                ref={fileInputRef}
                id="board-upload"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                onChange={onFileSelect}
                className="sr-only-input"
              />

              <button
                type="button"
                className="dressvo-btn dressvo-btn--solid"
                onClick={openPhotoPicker}
              >
                CHOOSE PHOTOS ({photos.length}/{MAX_FILES})
              </button>

              {photos.length > 0 && (
                <>
                  <div className="photo-thumb-grid" aria-label="Selected photos">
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
                    onClick={handleAnalyzePhotos}
                  >
                    {analyzing
                      ? "ANALYZING PHOTOS..."
                      : `ANALYZE ${photos.length} PHOTO${photos.length === 1 ? "" : "S"} →`}
                  </button>
                </>
              )}

              {/* Sources Used Ledger */}
              {(photosUsedCount > 0 || linkReport) && (
                <div className="sources-ledger" aria-live="polite">
                  <span className="section-num">SOURCES USED</span>
                  {photosUsedCount > 0 && (
                    <p className="source-row source-row--ok">
                      ✓ PHOTOS: Used ({photosUsedCount} analyzed via{" "}
                      {visionConfigured ? "Gemini Vision" : "local analysis"}).
                    </p>
                  )}
                  {linkReport?.pinterest && (
                    <p
                      className={`source-row ${
                        linkReport.pinterest.readable ? "source-row--ok" : "source-row--warn"
                      }`}
                    >
                      {linkReport.pinterest.readable ? "✓" : "×"} PINTEREST LINK:{" "}
                      {linkReport.pinterest.reason}{" "}
                      {!linkReport.pinterest.readable && (
                        <button
                          type="button"
                          className="filter-clear-btn"
                          onClick={openPhotoPicker}
                        >
                          CHOOSE PHOTOS
                        </button>
                      )}
                    </p>
                  )}
                  {linkReport?.instagram && (
                    <p className="source-row source-row--warn">
                      × INSTAGRAM: {linkReport.instagram.reason}{" "}
                      <button
                        type="button"
                        className="filter-clear-btn"
                        onClick={openPhotoPicker}
                      >
                        CHOOSE PHOTOS
                      </button>
                    </p>
                  )}
                </div>
              )}

              {/* Optional Pinterest Link & Instagram Handle */}
              <div className="optional-links-box">
                <span className="section-num">OPTIONAL LINKS (REFERENCE ONLY)</span>
                <input
                  id="onboarding-pin-url"
                  type="url"
                  className="dressvo-input"
                  placeholder="Pinterest board link (optional)"
                  value={pinterestUrl}
                  onChange={(e) => setPinterestUrl(e.target.value)}
                />
                <input
                  id="onboarding-ig"
                  type="text"
                  className="dressvo-input"
                  placeholder="Instagram handle (optional, e.g. @thefrankieshop)"
                  value={instagramInput}
                  onChange={(e) => setInstagramInput(e.target.value)}
                />
                {(pinterestUrl.trim() || instagramInput.trim()) && (
                  <button
                    type="button"
                    className="dressvo-btn dressvo-btn--outline"
                    style={{ minHeight: 36, fontSize: 10.5 }}
                    disabled={linkCheckLoading}
                    onClick={handleCheckLinks}
                  >
                    {linkCheckLoading ? "CHECKING LINKS..." : "CHECK LINK ACCESS"}
                  </button>
                )}
              </div>
            </div>

            {/* 02 · Name & Style Direction */}
            <div className="onboarding-divider">
              <div className="field-group">
                <label className="field-label" htmlFor="onboarding-name">
                  02 · Your Name
                </label>
                <input
                  id="onboarding-name"
                  type="text"
                  className="dressvo-input"
                  placeholder="Your name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>

              <div className="field-group">
                <span className="field-label">Style Direction</span>
                <div
                  className="lean-grid"
                  role="group"
                  aria-label="Masculine or feminine style"
                >
                  {LEAN_OPTIONS.map((opt) => {
                    const active = styleLean === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        className={`lean-btn ${active ? "is-selected" : ""}`}
                        aria-pressed={active}
                        onClick={() => setStyleLean(active ? "" : opt.value)}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="field-group">
                <span className="field-label">
                  Size (Optional{preferredSize ? ` · ${preferredSize}` : " · Any"})
                </span>
                <p className="field-hint">
                  When set, Discover only shows items verified in stock in your size. Leave unselected to skip.
                </p>
                <div className="tag-list" role="group" aria-label="Preferred clothing size">
                  {SIZE_OPTIONS.map((sz) => {
                    const active = preferredSize.toUpperCase() === sz;
                    return (
                      <button
                        key={sz}
                        type="button"
                        className={`tag-chip ${active ? "is-selected" : ""}`}
                        aria-pressed={active}
                        onClick={() => setPreferredSize(active ? "" : sz)}
                      >
                        {sz}
                      </button>
                    );
                  })}
                  {preferredSize && (
                    <button
                      type="button"
                      className="filter-clear-btn"
                      onClick={() => setPreferredSize("")}
                    >
                      SKIP SIZE
                    </button>
                  )}
                </div>
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="onboarding-budget">
                  Max budget per item ({budgetDollars ? `Under $${budgetDollars}` : "No limit"})
                </label>
                <p className="field-hint">
                  Enforced in Discover and Ask the Stylist. Higher prices only appear if you change this cap.
                </p>
                <div className="tag-list" role="group" aria-label="Max budget per item">
                  {BUDGET_PRESETS.map((b) => {
                    const dollars = String(b.cents / 100);
                    const active = !customBudgetMode && budgetDollars === dollars;
                    return (
                      <button
                        key={b.label}
                        type="button"
                        className={`tag-chip ${active ? "is-selected" : ""}`}
                        aria-pressed={active}
                        onClick={() => {
                          setCustomBudgetMode(false);
                          setBudgetDollars(dollars);
                        }}
                      >
                        {b.label}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    className={`tag-chip ${customBudgetMode ? "is-selected" : ""}`}
                    aria-pressed={customBudgetMode}
                    onClick={() => setCustomBudgetMode(true)}
                  >
                    CUSTOM
                  </button>
                  <button
                    type="button"
                    className={`tag-chip ${!customBudgetMode && !budgetDollars ? "is-selected" : ""}`}
                    aria-pressed={!customBudgetMode && !budgetDollars}
                    onClick={() => {
                      setCustomBudgetMode(false);
                      setBudgetDollars("");
                    }}
                  >
                    NO LIMIT
                  </button>
                </div>
                {customBudgetMode && (
                  <input
                    id="onboarding-budget"
                    type="number"
                    min={1}
                    max={50000}
                    step={1}
                    inputMode="numeric"
                    className="dressvo-input"
                    placeholder="Enter max price in USD (e.g. 180)"
                    value={budgetDollars}
                    onChange={(e) => setBudgetDollars(e.target.value)}
                  />
                )}
              </div>

              <div className="field-group">
                <span className="field-label">
                  Season ({preferredSeason ? preferredSeason.toUpperCase() : "Auto · Current Season"})
                </span>
                <p className="field-hint">
                  Uses the current season by default, or pick another season if you’re shopping ahead or traveling.
                </p>
                <div className="tag-list" role="group" aria-label="Preferred season">
                  {SEASON_OPTIONS.map((opt) => {
                    const active = preferredSeason === opt.value;
                    return (
                      <button
                        key={opt.label}
                        type="button"
                        className={`tag-chip ${active ? "is-selected" : ""}`}
                        aria-pressed={active}
                        onClick={() => setPreferredSeason(opt.value)}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="field-group">
                <span className="field-label">Delivery Speed (Optional)</span>
                <p className="field-hint">
                  Boosts items with a verified arrival estimate within 7 days when available from the retailer.
                </p>
                <div className="tag-list">
                  <button
                    type="button"
                    className={`tag-chip ${preferFastDelivery ? "is-selected" : ""}`}
                    aria-pressed={preferFastDelivery}
                    onClick={() => setPreferFastDelivery((prev) => !prev)}
                  >
                    {preferFastDelivery ? "✓ " : ""}PREFER DELIVERY WITHIN 7 DAYS
                  </button>
                </div>
                {preferFastDelivery && (
                  <input
                    id="onboarding-zip"
                    type="text"
                    inputMode="numeric"
                    maxLength={10}
                    className="dressvo-input"
                    placeholder="Optional US ZIP code (used only to check delivery)"
                    value={deliveryZip}
                    onChange={(e) => setDeliveryZip(e.target.value)}
                  />
                )}
              </div>
            </div>

            {/* 03 · Searchable Multi-Select Favorite Brands */}
            <div className="onboarding-divider">
              <span className="field-label">
                03 · Favorite Brands ({favoredBrands.length})
              </span>
              <input
                type="search"
                className="dressvo-input"
                aria-label="Search favorite brands"
                placeholder="Search US shop-ready & inspiration brands..."
                value={brandSearch}
                onChange={(e) => setBrandSearch(e.target.value)}
              />
              <div className="tag-grid">
                {filteredBrands.map((brand) => {
                  const selected = favoredBrands.includes(brand);
                  const inCatalog = catalogBrandSet.has(brand);
                  return (
                    <button
                      key={brand}
                      type="button"
                      className={`tag-chip ${selected ? "is-selected" : ""}`}
                      aria-pressed={selected}
                      onClick={() => toggleBrand(brand)}
                    >
                      {brand}
                      {inCatalog ? " · SHOP" : ""}
                    </button>
                  );
                })}
              </div>
              <div className="stylist-bar" style={{ marginBottom: 0 }}>
                <input
                  id="onboarding-custom-brand"
                  type="text"
                  className="stylist-input"
                  aria-label="Add your own brand"
                  placeholder="Add your own brand as inspiration..."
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
                Brands marked · SHOP are live in the US catalog and boost matching cards; other brands are saved as style inspiration.
              </p>
            </div>

            {/* 04 · Colors, Style, Category, Silhouette (each with Add your own) */}
            <div className="onboarding-divider">
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <span className="field-label">
                  04 · Preferences ({totalTags} Selected)
                </span>
                {totalTags > 0 && (
                  <button
                    type="button"
                    className="filter-clear-btn"
                    onClick={handleClearBoard}
                    disabled={saving}
                  >
                    CLEAR ALL
                  </button>
                )}
              </div>

              {(["color", "style", "category", "silhouette"] as const).map(
                (bucket) => {
                  const allOptions = Array.from(
                    new Set([...TAG_VOCABULARY[bucket], ...summary[bucket]])
                  );
                  return (
                    <div key={bucket} className="field-group" style={{ gap: 6 }}>
                      <span className="section-num">
                        {bucket.toUpperCase()} ({summary[bucket].length})
                      </span>
                      <div className="tag-grid">
                        {allOptions.map((tag) => {
                          const selected = summary[bucket].includes(tag);
                          return (
                            <button
                              key={tag}
                              type="button"
                              className={`tag-chip ${
                                bucket === "color" ? "tag-chip--swatch" : ""
                              } ${selected ? "is-selected" : ""}`}
                              aria-pressed={selected}
                              onClick={() => toggleTag(bucket, tag)}
                            >
                              {bucket === "color" && (
                                <span
                                  className="swatch-dot"
                                  style={{
                                    backgroundColor:
                                      COLOR_SWATCHES[tag] || "#8F96A3",
                                  }}
                                  aria-hidden="true"
                                />
                              )}
                              <span>{tag.replace(/-/g, " ")}</span>
                            </button>
                          );
                        })}
                      </div>
                      <div className="stylist-bar" style={{ marginBottom: 0 }}>
                        <input
                          type="text"
                          className="stylist-input"
                          aria-label={`Add your own ${bucket}`}
                          placeholder={`Add your own ${bucket}...`}
                          value={customInputs[bucket]}
                          onChange={(e) =>
                            setCustomInputs((prev) => ({
                              ...prev,
                              [bucket]: e.target.value,
                            }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              addCustomTag(bucket);
                            }
                          }}
                        />
                        <button
                          type="button"
                          className="stylist-submit"
                          disabled={!customInputs[bucket].trim()}
                          onClick={() => addCustomTag(bucket)}
                        >
                          ADD
                        </button>
                      </div>
                    </div>
                  );
                }
              )}
            </div>

            <div className="summary-controls">
              <button
                type="button"
                className="dressvo-btn dressvo-btn--outline"
                onClick={handleSkip}
              >
                SKIP
              </button>
              <button
                type="button"
                className="dressvo-btn dressvo-btn--solid"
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
