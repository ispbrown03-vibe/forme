"use client";

import Link from "next/link";
import React, { useState } from "react";
import { LOOP01_FIXTURE_PRODUCTS, formatPrice } from "@/lib/fixtures";

function splitBrand(brand: string): string[] {
  const words = brand.trim().split(/\s+/);
  return words.length > 1 ? [words[0], words.slice(1).join(" ")] : [brand];
}

export default function HomeSwipePreview({
  primaryHref,
}: {
  primaryHref: string;
}) {
  const [index, setIndex] = useState(0);
  const [history, setHistory] = useState<Array<{ idx: number; action: "like" | "pass" }>>([]);
  const [status, setStatus] = useState("SWIPE TO TEACH IT");

  const card = LOOP01_FIXTURE_PRODUCTS[index] ?? null;

  const act = (action: "like" | "pass") => {
    if (!card) return;
    setHistory((prev) => [...prev, { idx: index, action }]);
    setStatus(action === "like" ? "NOTED: LIKED →" : "NOTED: PASSED ←");
    setIndex((i) => i + 1);
  };

  const undo = () => {
    if (history.length === 0) return;
    const last = history[history.length - 1];
    setHistory((prev) => prev.slice(0, -1));
    setIndex(last.idx);
    setStatus("SWIPE TO TEACH IT");
  };

  const reset = () => {
    setHistory([]);
    setIndex(0);
    setStatus("SWIPE TO TEACH IT");
  };

  const likedCount = history.filter((h) => h.action === "like").length;

  return (
    <div className="home-swipe-box" aria-label="Interactive DRESSVO swipe preview">
      <div className="window-bar">
        <span className="window-brand">
          <span className="sq-dot" aria-hidden="true" /> DRESSVO
        </span>
        <span>{status}</span>
      </div>

      <div className="home-swipe-inner">
        {card ? (
          <>
            <div className="home-card-stack">
              {index < LOOP01_FIXTURE_PRODUCTS.length - 1 && (
                <div className="stack-lip stack-lip--first" aria-hidden="true" />
              )}
              <article className="home-preview-card">
                <div className="home-preview-photo">
                  <img
                    src={card.imageUrl}
                    alt={`${card.brand} ${card.name}`}
                    className="card-image"
                  />
                  <span className="demo-pill">FIXTURE</span>
                </div>
                <div className="card-meta">
                  <div className="meta-left">
                    <p className="brand-name">
                      {splitBrand(card.brand).map((line, i) => (
                        <React.Fragment key={i}>
                          {i > 0 && <br />}
                          {line}
                        </React.Fragment>
                      ))}
                    </p>
                    <p className="garment-price">
                      {formatPrice(card.priceCents, card.currency)}
                    </p>
                  </div>
                  <div className="meta-right">
                    <p className="garment-title">{card.name}</p>
                    <span className="section-num" style={{ marginBottom: 0 }}>
                      {card.retailer.toUpperCase()}
                    </span>
                  </div>
                </div>
              </article>
            </div>

            <div className="home-preview-actions">
              <button
                type="button"
                className="dressvo-btn dressvo-btn--outline"
                onClick={undo}
                disabled={history.length === 0}
              >
                UNDO
              </button>
              <button
                type="button"
                className="dressvo-btn dressvo-btn--outline"
                onClick={() => act("pass")}
              >
                × PASS
              </button>
              <button
                type="button"
                className="dressvo-btn dressvo-btn--solid"
                onClick={() => act("like")}
              >
                ♥ LIKE
              </button>
            </div>
          </>
        ) : (
          <div className="home-preview-done">
            <p className="section-num">(PREVIEW COMPLETE)</p>
            <h3 className="summary-heading">
              {likedCount} OF {LOOP01_FIXTURE_PRODUCTS.length} LIKED.
            </h3>
            <p className="summary-copy">
              Create your account to save likes, upload a Pinterest board, and rank real pieces.
            </p>
            <div className="home-preview-done-actions">
              <button
                type="button"
                className="dressvo-btn dressvo-btn--outline"
                onClick={reset}
              >
                REPLAY
              </button>
              <Link href={primaryHref} className="dressvo-btn dressvo-btn--solid">
                FIND MY STYLE →
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
