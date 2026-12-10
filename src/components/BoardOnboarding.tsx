"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import React, { useState } from "react";
import { TAG_VOCABULARY } from "@/lib/fixtures";
import type { BoardTagSummary, TasteProfile } from "@/lib/types";

interface BoardOnboardingProps {
  initialProfile: TasteProfile;
  visionConfigured: boolean;
}

const MAX_FILES = 5;
const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export default function BoardOnboarding({
  initialProfile,
  visionConfigured,
}: BoardOnboardingProps) {
  const router = useRouter();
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
    setStatusMsg(`${chosen.length} image${chosen.length === 1 ? "" : "s"} ready. Click "Analyze Board" to extract tags.`);
  };

  const handleAnalyze = async () => {
    if (files.length === 0 || analyzing) return;
    setAnalyzing(true);
    setError(null);
    setStatusMsg("Analyzing images in memory (uploads are discarded after extraction)...");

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
      setStatusMsg("Board analyzed and raw images discarded. Review or adjust tags below.");
    } catch {
      setError("Network error while analyzing board. Retry or skip to Discover.");
      setStatusMsg(null);
    } finally {
      setAnalyzing(false);
    }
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

  const handleSaveTags = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/onboarding/board", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "save-tags", summary }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not save board tags.");
        setSaving(false);
        return;
      }
      setBoardStatus(data.profile.boardStatus);
      router.push("/discover");
      router.refresh();
    } catch {
      setError("Network error saving tags.");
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
        setStatusMsg("Board influence cleared. Your swipe history remains intact.");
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
      <main className="discovery-screen discovery-screen--scroll" aria-label="Pinterest board onboarding">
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
          <p className="section-num">(05) TASTE SEED</p>
          <h1 className="headline">UPLOAD YOUR PINTEREST BOARD.</h1>
        </div>
      </div>

      <section className="swipe-window">
        <div className="window-bar">
          <span className="window-brand">
            <span className="sq-dot" aria-hidden="true" /> BOARD SCREENSHOTS
          </span>
          <span>{boardStatus === "analyzed" ? "ACTIVE" : "OPTIONAL"}</span>
        </div>

        <div className="window-body" style={{ gap: 10 }}>
          <p className="summary-copy">
            Upload up to 5 screenshots of your Pinterest board or saved pin images (JPEG, PNG, or WebP, max 5 MB each). No Pinterest login required—images are processed in memory and discarded immediately after extracting tags.
          </p>

          {!visionConfigured && (
            <div className="inline-notice" role="status">
              <span>
                Vision API key is not configured locally. You can still test file validation, pick tags manually below, or skip straight to swiping.
              </span>
            </div>
          )}

          {error && (
            <div className="inline-notice inline-notice--error" role="alert">
              <span>{error}</span>
              {files.length > 0 && (
                <button type="button" className="filter-clear-btn" onClick={handleAnalyze}>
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

          <div className="field-group">
            <label className="field-label" htmlFor="board-upload">
              Board screenshots or pin images (1–5)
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
          </div>

          {files.length > 0 && (
            <button
              type="button"
              className="forme-btn forme-btn--solid"
              disabled={analyzing}
              onClick={handleAnalyze}
            >
              {analyzing ? "ANALYZING BOARD..." : `ANALYZE BOARD (${files.length}) →`}
            </button>
          )}

          {/* Editable Normalized Tag Summary */}
          <div style={{ borderTop: "1.5px solid var(--forme-red)", paddingTop: 10, display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span className="field-label">DETECTED / EDITABLE TAGS ({totalTags})</span>
              {totalTags > 0 && (
                <button
                  type="button"
                  className="filter-clear-btn"
                  onClick={handleClearBoard}
                  disabled={saving}
                >
                  CLEAR BOARD
                </button>
              )}
            </div>

            {(["style", "color", "category", "silhouette"] as const).map((bucket) => (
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
                        onClick={() => toggleTag(bucket, tag)}
                      >
                        {tag}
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
              onClick={handleSaveTags}
            >
              {saving ? "SAVING..." : "SAVE & SWIPE →"}
            </button>
          </div>
        </div>
      </section>
    </main>
    </div>
  );
}
