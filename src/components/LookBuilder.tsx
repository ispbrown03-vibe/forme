"use client";

import Link from "next/link";
import React, { useState } from "react";
import { formatPrice, formatRetailerHost } from "@/lib/fixtures";
import type { Product } from "@/lib/types";

interface LookSlotResult {
  slot: string;
  label: string;
  category: string;
  status: "matched-catalog" | "over-budget" | "missing-catalog";
  source: "catalog" | "none";
  product: Product | null;
  lowestCatalogPriceCents?: number;
  reason: string;
}

interface LookResponse {
  referenceName: string;
  budgetCents: number;
  combinedPriceCents: number;
  remainingCents: number;
  matchedCount: number;
  requiredPieces: number;
  retailerCount: number;
  completeLookPassed: boolean;
  runtime: {
    databaseMode: "neon-postgres" | "local-store";
    catalogMode: "live-catalog" | "fixtures";
    catalogSize: number;
    visionModelConfigured: boolean;
    liveRetailerDiscoveryWired: boolean;
  };
  slots: LookSlotResult[];
}

export default function LookBuilder({
  initialNeonConfigured,
  initialVisionConfigured,
}: {
  initialNeonConfigured: boolean;
  initialVisionConfigured: boolean;
}) {
  const [budgetUsd, setBudgetUsd] = useState("300");
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>("/assets/hero/hero-09-seated.jpg");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<LookResponse | null>(null);

  const onFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const chosen = e.target.files?.[0] ?? null;
    setFile(chosen);
    if (chosen) {
      setPreviewUrl(URL.createObjectURL(chosen));
    }
  };

  const runLookSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      let res: Response;
      if (file) {
        const formData = new FormData();
        formData.append("budgetUsd", budgetUsd);
        formData.append("image", file);
        res = await fetch("/api/look", { method: "POST", body: formData });
      } else {
        res = await fetch("/api/look", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            budgetUsd: Number(budgetUsd) || 300,
            referenceName: "Sample Look (hero-09-seated.jpg)",
          }),
        });
      }
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not analyze look.");
        setLoading(false);
        return;
      }
      setResult(data);
    } catch {
      setError("Network error while matching look.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="viewport-shell">
      <main
        className="discovery-screen discovery-screen--scroll"
        aria-label="FORME Shop a Look"
      >
        <header className="site-bar">
          <Link href="/discover" className="wordmark">
            FORME/
          </Link>
          <nav className="site-nav">
            <Link href="/discover" className="nav-link">
              DISCOVER
            </Link>
            <Link href="/saved" className="saved-box">
              SAVED
            </Link>
          </nav>
        </header>

        <div className="intro-strip">
          <div>
            <p className="section-num">(LOOK) SHOP THE REFERENCE</p>
            <h1 className="headline">BUILD A COMPLETE LOOK.</h1>
          </div>
        </div>

        <section className="swipe-window">
          <div className="window-bar">
            <span className="window-brand">
              <span className="sq-dot" aria-hidden="true" /> OUTFIT MATCHER
            </span>
            <span>
              {initialNeonConfigured ? "NEON LIVE" : "LOCAL STORE"}
            </span>
          </div>

          <div className="window-body" style={{ gap: 12 }}>
            <div className="inline-notice" role="status">
              <span>
                DB: {initialNeonConfigured ? "Neon Postgres" : "Local Store (DATABASE_URL not set)"} ·
                Vision: {initialVisionConfigured ? "Configured" : "Not configured"} ·
                Live Retailer Discovery: Not wired
              </span>
            </div>

            {error && (
              <div className="inline-notice inline-notice--error" role="alert">
                <span>{error}</span>
              </div>
            )}

            <form className="panel-form" style={{ marginTop: 0 }} onSubmit={runLookSearch}>
              <div style={{ display: "grid", gridTemplateColumns: "92px 1fr", gap: 10, alignItems: "start" }}>
                <img
                  src={previewUrl}
                  alt="Outfit reference"
                  style={{
                    width: 92,
                    height: 122,
                    objectFit: "cover",
                    border: "1.5px solid var(--forme-red)",
                    display: "block",
                  }}
                />
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <div className="field-group">
                    <label className="field-label" htmlFor="look-image">
                      Outfit / Pinterest Photo
                    </label>
                    <input
                      id="look-image"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={onFileChange}
                      className="forme-input"
                      style={{ height: "auto", padding: "6px 8px", fontSize: 11 }}
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label" htmlFor="look-budget">
                      Total Budget (USD)
                    </label>
                    <input
                      id="look-budget"
                      type="number"
                      min={20}
                      max={10000}
                      className="forme-input"
                      style={{ height: 34 }}
                      value={budgetUsd}
                      onChange={(e) => setBudgetUsd(e.target.value)}
                    />
                  </div>
                </div>
              </div>

              <button
                type="submit"
                className="forme-btn forme-btn--solid"
                disabled={loading}
              >
                {loading ? "MATCHING LOOK..." : `FIND COMPLETE LOOK UNDER $${budgetUsd} →`}
              </button>
            </form>

            {result && (
              <div className="onboarding-divider" aria-live="polite">
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "baseline",
                    gap: 8,
                  }}
                >
                  <span className="field-label">
                    {result.completeLookPassed
                      ? "COMPLETE LOOK FOUND"
                      : `INCOMPLETE (${result.matchedCount} OF ${result.requiredPieces}+ PIECES)`}
                  </span>
                  <span className="garment-price">
                    TOTAL: {formatPrice(result.combinedPriceCents)} /{" "}
                    {formatPrice(result.budgetCents)}
                  </span>
                </div>

                <p className="field-hint">
                  Matched {result.matchedCount} piece(s) across {result.retailerCount} retailer(s) from the{" "}
                  {result.runtime.databaseMode === "neon-postgres"
                    ? "Neon catalog"
                    : "local sample catalog"}{" "}
                  ({result.runtime.catalogSize} active items). Live retailer discovery: 0 (not wired).
                </p>

                <ul className="saved-list">
                  {result.slots.map((s) => (
                    <li key={s.slot} className="saved-item" style={{ gridTemplateColumns: s.product ? "58px 1fr" : "1fr" }}>
                      {s.product ? (
                        <>
                          <img
                            className="saved-thumb"
                            src={s.product.imageUrl}
                            alt={s.product.name}
                          />
                          <div className="saved-meta">
                            <div className="saved-top">
                              <span className="saved-brand">
                                {s.product.brand} · CATALOG
                              </span>
                              <span className="saved-price">
                                {formatPrice(s.product.priceCents, s.product.currency)}
                              </span>
                            </div>
                            <p className="saved-name">{s.product.name}</p>
                            <a
                              className="retailer-link"
                              href={s.product.canonicalUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              <span>
                                {formatRetailerHost(
                                  s.product.canonicalUrl,
                                  s.product.retailer
                                )}
                              </span>
                              <span aria-hidden="true">↗</span>
                            </a>
                          </div>
                        </>
                      ) : (
                        <div className="saved-meta">
                          <div className="saved-top">
                            <span className="saved-brand">
                              MISSING: {s.label.toUpperCase()}
                            </span>
                            <span className="section-num" style={{ marginBottom: 0 }}>
                              {s.status === "over-budget" ? "OVER BUDGET" : "NOT IN CATALOG"}
                            </span>
                          </div>
                          <p className="field-hint">{s.reason}</p>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
