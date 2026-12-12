"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import React, { useState } from "react";
import { formatPrice, formatRetailerHost } from "@/lib/fixtures";
import { ProductImage } from "./ProductImage";
import type { Product } from "@/lib/types";

interface SavedListClientProps {
  initialItems: Product[];
  userEmail: string;
  userId: string;
}

export default function SavedListClient({
  initialItems,
  userEmail,
  userId,
}: SavedListClientProps) {
  const router = useRouter();
  const [items, setItems] = useState<Product[]>(initialItems);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const trackRetailerClick = () => {
    try {
      fetch("/api/analytics/click", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ event: "retailer_click" }),
        keepalive: true,
      }).catch(() => {});
    } catch {
      // Ignore
    }
  };

  const handleRemove = async (productId: string) => {
    if (removingId) return;
    setRemovingId(productId);
    setError(null);
    try {
      const res = await fetch("/api/saved", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not remove that item right now.");
        return;
      }
      const nextItems: Product[] = Array.isArray(data.items)
        ? data.items
        : items.filter((p) => p.id !== productId);
      setItems(nextItems);
      try {
        window.sessionStorage.setItem(`dressvo:savedCount:${userId}`, String(nextItems.length));
      } catch {
        // Ignore
      }
      router.refresh();
    } catch {
      setError("Network error while removing item. Please try again.");
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <>
      <div className="intro-strip">
        <div>
          <p className="section-num">(04) SAVED EDIT</p>
          <h1 className="headline">
            {items.length} {items.length === 1 ? "PIECE" : "PIECES"} SAVED.
          </h1>
        </div>
      </div>

      <section className="swipe-window">
        <div className="window-bar">
          <span className="window-brand">
            <span className="sq-dot" aria-hidden="true" /> SAVED FROM LIKES
          </span>
          <span>{userEmail.toUpperCase()}</span>
        </div>

        <div className="window-body">
          {error && (
            <div className="inline-notice inline-notice--error" role="alert">
              <span>{error}</span>
            </div>
          )}

          {items.length === 0 ? (
            <div className="summary-view">
              <div className="summary-empty">
                YOU HAVE NOT LIKED ANY PIECES YET. SWIPE RIGHT OR TAP ♥ LIKE ON DISCOVER TO SAVE ITEMS HERE.
              </div>
              <Link
                href="/discover"
                className="dressvo-btn dressvo-btn--solid"
                style={{ marginTop: 14 }}
              >
                RETURN TO DISCOVER →
              </Link>
            </div>
          ) : (
            <div className="summary-view">
              <ul className="saved-list">
                {items.map((item) => (
                  <li key={item.id} className="saved-item">
                    <ProductImage
                      className="saved-thumb"
                      imageUrl={item.imageUrl}
                      imagePermission={item.imagePermission}
                      brand={item.brand}
                      name={item.name}
                      compact
                    />
                    <div className="saved-meta">
                      <div className="saved-top">
                        <span className="saved-brand">{item.brand}</span>
                        <span className="saved-price">
                          {formatPrice(item.priceCents, item.currency)}
                        </span>
                      </div>
                      <p className="saved-name">{item.name}</p>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 10,
                          marginTop: 4,
                        }}
                      >
                        <a
                          className="retailer-link"
                          href={item.canonicalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={trackRetailerClick}
                          title={`Opens ${item.retailer} in a new tab`}
                        >
                          <span>
                            Buy at {item.retailer || formatRetailerHost(item.canonicalUrl, item.retailer)}
                          </span>
                          <span aria-hidden="true">↗</span>
                        </a>
                        <button
                          type="button"
                          className="filter-clear-btn"
                          disabled={removingId === item.id}
                          onClick={() => handleRemove(item.id)}
                          aria-label={`Remove ${item.name} from Saved`}
                        >
                          {removingId === item.id ? "REMOVING..." : "REMOVE"}
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>

              <div className="summary-controls" style={{ gridTemplateColumns: "1fr" }}>
                <Link href="/discover" className="dressvo-btn dressvo-btn--solid">
                  ← CONTINUE SWIPING
                </Link>
              </div>
              <p
                style={{
                  margin: "12px 0 0",
                  textAlign: "center",
                  fontSize: 11,
                  opacity: 0.65,
                }}
              >
                DRESSVO may earn a commission when you buy through our links.
              </p>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
