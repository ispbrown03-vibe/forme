"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { formatPrice, formatRetailerHost } from "@/lib/fixtures";
import type { AuthUser, Product, StylistFilters } from "@/lib/types";

interface DiscoveryAppProps {
  initialUser: AuthUser | null;
  initialDeck: Product[];
  initialMode: "live-catalog" | "fixtures";
  initialTotalCatalog: number;
  initialSavedCount: number;
  initialLastDecisionId: string | null;
  initialBoardStatus: "none" | "skipped" | "analyzed";
}

function splitBrandLines(brand: string): string[] {
  const words = brand.trim().split(/\s+/);
  if (words.length <= 1) return [brand];
  return [words[0], words.slice(1).join(" ")];
}

export default function DiscoveryApp({
  initialUser,
  initialDeck,
  initialMode,
  initialTotalCatalog,
  initialSavedCount,
  initialLastDecisionId,
  initialBoardStatus,
}: DiscoveryAppProps) {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(initialUser);
  const [deck, setDeck] = useState<Product[]>(initialDeck);
  const [mode, setMode] = useState<"live-catalog" | "fixtures">(initialMode);
  const [totalCatalog, setTotalCatalog] = useState<number>(initialTotalCatalog);
  const [savedCount, setSavedCount] = useState<number>(initialSavedCount);
  const [lastDecisionId, setLastDecisionId] = useState<string | null>(
    initialLastDecisionId
  );

  // Guest-only local history so unauthenticated Loop 01 preview works seamlessly
  const [guestHistory, setGuestHistory] = useState<
    Array<{ product: Product; decision: "like" | "pass" }>
  >([]);

  const [statusText, setStatusText] = useState<string>("SWIPE TO TEACH IT");
  const [exitDir, setExitDir] = useState<"like" | "pass" | null>(null);
  const [savedPulse, setSavedPulse] = useState<boolean>(false);
  const [isBusy, setIsBusy] = useState<boolean>(false);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [writeError, setWriteError] = useState<{
    message: string;
    productId: string;
    decision: "like" | "pass";
    requestId: string;
  } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState<boolean>(false);

  // Loop 06 Stylist Search state
  const [stylistQuery, setStylistQuery] = useState<string>("");
  const [stylistLoading, setStylistLoading] = useState<boolean>(false);
  const [activeFilters, setActiveFilters] = useState<StylistFilters | null>(null);
  const [preSearchDeck, setPreSearchDeck] = useState<Product[] | null>(null);

  // Pointer drag state
  const cardRef = useRef<HTMLElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    dx: number;
    locked: boolean;
  } | null>(null);
  const [dragDx, setDragDx] = useState<number>(0);

  const activeCard = deck[0] ?? null;
  const displayTotal = activeFilters
    ? deck.length
    : user
      ? totalCatalog
      : initialDeck.length;
  const swipedIndex =
    displayTotal === 0
      ? 0
      : activeFilters
        ? 1
        : user
          ? Math.min(totalCatalog, totalCatalog - deck.length + 1)
          : Math.min(initialDeck.length, guestHistory.length + 1);

  const canUndo = user ? Boolean(lastDecisionId) : guestHistory.length > 0;

  const triggerSavedPulse = useCallback(() => {
    setSavedPulse(true);
    window.setTimeout(() => setSavedPulse(false), 260);
  }, []);

  const commitSwipe = useCallback(
    async (
      decision: "like" | "pass",
      retryContext?: { productId: string; requestId: string }
    ) => {
      if (isBusy) return;
      const target = retryContext
        ? deck.find((p) => p.id === retryContext.productId) ?? activeCard
        : activeCard;
      if (!target) return;

      setWriteError(null);
      setNotice(null);

      // Guest fixture mode (no backend write)
      if (!user) {
        setIsBusy(true);
        setExitDir(decision);
        setStatusText(decision === "like" ? "NOTED: LIKED →" : "NOTED: PASSED ←");
        if (decision === "like") triggerSavedPulse();
        window.setTimeout(() => {
          setGuestHistory((prev) => [...prev, { product: target, decision }]);
          setDeck((prev) => prev.slice(1));
          if (decision === "like") setSavedCount((c) => c + 1);
          setExitDir(null);
          setDragDx(0);
          setIsBusy(false);
        }, 210);
        return;
      }

      // Authenticated mode: persist to server, retain card on error for retry
      setIsBusy(true);
      const requestId =
        retryContext?.requestId ||
        `${target.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      try {
        const res = await fetch("/api/swipes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            productId: target.id,
            decision,
            clientRequestId: requestId,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setWriteError({
            message:
              data.error ||
              "Could not save your swipe. Your card is still here—retry below.",
            productId: target.id,
            decision,
            requestId,
          });
          setDragDx(0);
          setIsBusy(false);
          return;
        }

        setExitDir(decision);
        setStatusText(decision === "like" ? "NOTED: LIKED →" : "NOTED: PASSED ←");
        if (decision === "like") triggerSavedPulse();
        window.setTimeout(() => {
          setSavedCount(data.savedCount);
          setLastDecisionId(data.lastDecisionId);
          setTotalCatalog(data.totalCatalog);
          setMode(data.mode);
          if (activeFilters) {
            setDeck((prev) => prev.filter((p) => p.id !== target.id));
            setPreSearchDeck(data.deck);
          } else {
            setDeck(data.deck);
          }
          setExitDir(null);
          setDragDx(0);
          setIsBusy(false);
        }, 210);
      } catch {
        setWriteError({
          message:
            "Network error while saving swipe. No phantom like was created—retry below.",
          productId: target.id,
          decision,
          requestId,
        });
        setDragDx(0);
        setIsBusy(false);
      }
    },
    [activeCard, activeFilters, deck, isBusy, triggerSavedPulse, user]
  );

  const handleUndo = useCallback(async () => {
    if (isBusy || !canUndo) return;
    setWriteError(null);
    setNotice(null);

    if (!user) {
      const last = guestHistory[guestHistory.length - 1];
      if (!last) return;
      setGuestHistory((prev) => prev.slice(0, -1));
      setDeck((prev) => [last.product, ...prev]);
      if (last.decision === "like") setSavedCount((c) => Math.max(0, c - 1));
      setStatusText("UNDONE");
      setNotice(`Restored ${last.product.brand}.`);
      return;
    }

    setIsBusy(true);
    try {
      const res = await fetch("/api/swipes/undo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expectedDecisionId: lastDecisionId }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.latestDecisionId) {
          setLastDecisionId(data.latestDecisionId);
        }
        setNotice(data.error || "Could not undo that swipe.");
        setIsBusy(false);
        return;
      }

      setSavedCount(data.savedCount);
      setLastDecisionId(data.lastDecisionId);
      setTotalCatalog(data.totalCatalog);
      setDeck(data.deck);
      setActiveFilters(null);
      setPreSearchDeck(null);
      setStatusText("UNDONE");
      setNotice("Last swipe undone.");
    } catch {
      setNotice("Could not reach the server to undo. Try again.");
    } finally {
      setIsBusy(false);
    }
  }, [canUndo, guestHistory, isBusy, lastDecisionId, user]);

  const handleRestartGuest = () => {
    setGuestHistory([]);
    setDeck(initialDeck);
    setSavedCount(0);
    setStatusText("SWIPE TO TEACH IT");
    setNotice(null);
  };

  const handleStylistSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = stylistQuery.trim();
    if (!q || stylistLoading) return;

    setStylistLoading(true);
    setNotice(null);
    setWriteError(null);

    try {
      const res = await fetch("/api/stylist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: q }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice(
          data.error ||
            "Stylist search failed. Regular Discover swiping is still available."
        );
        return;
      }

      if (!activeFilters) {
        setPreSearchDeck(deck);
      }
      setActiveFilters(data.filters);
      setDeck(data.items);
      setStatusText(`STYLIST: ${data.totalMatched} FOUND`);
      if (data.filters?.warning) {
        setNotice(data.filters.warning);
      }
    } catch {
      setNotice(
        "Stylist request could not complete. Regular Discover swiping remains usable."
      );
    } finally {
      setStylistLoading(false);
    }
  };

  const clearStylistFilter = async () => {
    setActiveFilters(null);
    setStylistQuery("");
    setNotice(null);
    setStatusText("SWIPE TO TEACH IT");
    if (preSearchDeck) {
      setDeck(preSearchDeck);
      setPreSearchDeck(null);
    } else {
      const res = await fetch("/api/discover");
      if (res.ok) {
        const data = await res.json();
        setDeck(data.deck);
      }
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    router.refresh();
    window.location.href = "/";
  };

  // Keyboard shortcuts (ArrowLeft = Pass, ArrowRight = Like, Z/Backspace = Undo)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (document.activeElement as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      if (e.key === "ArrowRight" && activeCard) {
        e.preventDefault();
        commitSwipe("like");
      } else if (e.key === "ArrowLeft" && activeCard) {
        e.preventDefault();
        commitSwipe("pass");
      } else if ((e.key === "z" || e.key === "Z" || e.key === "Backspace") && canUndo) {
        e.preventDefault();
        handleUndo();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeCard, canUndo, commitSwipe, handleUndo]);

  // Pointer swipe handlers
  const onPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (isBusy || !activeCard) return;
    if ((e.target as HTMLElement).closest("a, button")) return;
    if (e.button !== 0) return;
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      dx: 0,
      locked: false,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (!d.locked) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      if (Math.abs(dy) > Math.abs(dx)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
        dragRef.current = null;
        return;
      }
      d.locked = true;
    }
    d.dx = dx;
    setDragDx(dx);
  };

  const onPointerEnd = (e: React.PointerEvent<HTMLElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const { dx, locked } = d;
    dragRef.current = null;
    if (!locked) return;
    if (dx >= 82) {
      commitSwipe("like");
    } else if (dx <= -82) {
      commitSwipe("pass");
    } else {
      setDragDx(0);
    }
  };

  const dragRotation = Math.max(-5, Math.min(5, dragDx * 0.03));
  const likeOpacity =
    exitDir === "like" ? 1 : dragDx > 12 ? Math.min(1, dragDx / 82) : 0;
  const passOpacity =
    exitDir === "pass" ? 1 : dragDx < -12 ? Math.min(1, Math.abs(dragDx) / 82) : 0;

  const guestLiked = guestHistory
    .filter((h) => h.decision === "like")
    .map((h) => h.product);

  const activeFilterSummary = activeFilters
    ? [
        activeFilters.color,
        activeFilters.category,
        ...(activeFilters.tags ?? []),
        typeof activeFilters.maxPriceCents === "number"
          ? `under ${formatPrice(activeFilters.maxPriceCents, activeFilters.currency)}`
          : null,
      ]
        .filter(Boolean)
        .join(" · ")
        .toUpperCase() || activeFilters.rawQuery.toUpperCase()
    : null;

  return (
    <main className="discovery-screen" aria-label="FORME mobile clothing discovery">
      {/* Top Brand & Navigation Bar */}
      <header className="site-bar">
        <Link href={user ? "/discover" : "/"} className="wordmark">
          FORME/
        </Link>
        <nav className="site-nav" aria-label="Primary">
          {user ? (
            <>
              <Link href="/discover" className="nav-link" aria-current="page">
                DISCOVER
              </Link>
              <Link
                href="/saved"
                className={`saved-box ${savedCount > 0 ? "has-likes" : ""} ${savedPulse ? "is-pulsing" : ""}`}
              >
                SAVED {savedCount}
              </Link>
              <div className="account-menu-wrap">
                <button
                  type="button"
                  className="nav-link"
                  aria-expanded={menuOpen}
                  aria-haspopup="menu"
                  onClick={() => setMenuOpen((o) => !o)}
                >
                  MENU {menuOpen ? "▴" : "▾"}
                </button>
                {menuOpen && (
                  <div className="account-menu-panel" role="menu">
                    <Link
                      href="/look"
                      className="account-menu-item"
                      role="menuitem"
                      onClick={() => setMenuOpen(false)}
                    >
                      SHOP A LOOK
                    </Link>
                    <Link
                      href="/onboarding"
                      className="account-menu-item"
                      role="menuitem"
                      onClick={() => setMenuOpen(false)}
                    >
                      {initialBoardStatus === "analyzed"
                        ? "PINTEREST BOARD ✓"
                        : "PINTEREST BOARD"}
                    </Link>
                    <Link
                      href="/"
                      className="account-menu-item"
                      role="menuitem"
                      onClick={() => setMenuOpen(false)}
                    >
                      HOMEPAGE
                    </Link>
                    <button
                      type="button"
                      className="account-menu-item"
                      role="menuitem"
                      onClick={handleLogout}
                    >
                      SIGN OUT
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              <span
                className={`saved-box ${savedCount > 0 ? "has-likes" : ""} ${savedPulse ? "is-pulsing" : ""}`}
              >
                LIKED {savedCount}
              </span>
              <Link href="/login" className="nav-link">
                SIGN IN
              </Link>
              <Link href="/signup" className="saved-box">
                SIGN UP
              </Link>
            </>
          )}
        </nav>
      </header>

      {/* Editorial Headline Strip */}
      <div className="intro-strip">
        <div>
          <p className="section-num">
            (01) {mode === "fixtures" ? "DISCOVERY · FIXTURES" : "DISCOVERY"}
          </p>
          <h1 className="headline">SWIPE. IT LEARNS YOUR EYE.</h1>
        </div>
        <span className="index-tag" aria-live="polite">
          ({String(Math.min(swipedIndex, Math.max(displayTotal, 1))).padStart(2, "0")} /{" "}
          {String(displayTotal).padStart(2, "0")})
        </span>
      </div>

      {/* Loop 06: Single Stylist Request Input (optional; swiping stays available without it) */}
      <form className="stylist-bar" onSubmit={handleStylistSearch} role="search">
        <input
          type="search"
          className="stylist-input"
          aria-label="Ask AI stylist"
          placeholder='Ask stylist: "black going-out pants under $150"'
          value={stylistQuery}
          onChange={(e) => setStylistQuery(e.target.value)}
        />
        <button
          type="submit"
          className="stylist-submit"
          disabled={stylistLoading || stylistQuery.trim().length < 2}
        >
          {stylistLoading ? "..." : "ASK"}
        </button>
      </form>

      {activeFilters && (
        <div className="filter-banner" role="status">
          <span>FILTER: {activeFilterSummary}</span>
          <button
            type="button"
            className="filter-clear-btn"
            onClick={clearStylistFilter}
          >
            CLEAR
          </button>
        </div>
      )}

      {writeError && (
        <div className="inline-notice inline-notice--error" role="alert">
          <span>{writeError.message}</span>
          <button
            type="button"
            className="filter-clear-btn"
            onClick={() =>
              commitSwipe(writeError.decision, {
                productId: writeError.productId,
                requestId: writeError.requestId,
              })
            }
          >
            RETRY
          </button>
        </div>
      )}

      {notice && !writeError && (
        <div className="inline-notice" role="status">
          <span>{notice}</span>
          <button
            type="button"
            className="filter-clear-btn"
            onClick={() => setNotice(null)}
          >
            OK
          </button>
        </div>
      )}

      {/* Framed Swipe Window matching Section (04) SWIPE */}
      <section className="swipe-window" aria-label="Clothing card deck">
        <div className="window-bar">
          <span className="window-brand">
            <span className="sq-dot" aria-hidden="true" /> FORME
          </span>
          <span id="window-status">{statusText}</span>
        </div>

        <div className="window-body">
          {activeCard ? (
            <>
              <div className="card-stack-wrap">
                <div
                  className={`stack-lip stack-lip--second ${deck.length < 3 ? "is-hidden" : ""}`}
                  aria-hidden="true"
                />
                <div
                  className={`stack-lip stack-lip--first ${deck.length < 2 ? "is-hidden" : ""}`}
                  aria-hidden="true"
                />

                <article
                  ref={cardRef}
                  className={`garment-card ${
                    dragDx !== 0 ? "is-dragging" : ""
                  } ${exitDir === "like" ? "is-exiting-like" : ""} ${
                    exitDir === "pass" ? "is-exiting-pass" : ""
                  }`}
                  style={
                    dragDx !== 0 && !exitDir
                      ? {
                          transform: `translate3d(${dragDx}px, ${Math.abs(dragDx) * -0.04}px, 0) rotate(${dragRotation}deg)`,
                        }
                      : undefined
                  }
                  onPointerDown={onPointerDown}
                  onPointerMove={onPointerMove}
                  onPointerUp={onPointerEnd}
                  onPointerCancel={onPointerEnd}
                  aria-label={`${activeCard.brand} ${activeCard.name}`}
                >
                  <div className="photo-frame">
                    {brokenImages[activeCard.id] ? (
                      <div className="image-fallback" role="img" aria-label={activeCard.name}>
                        <span className="image-fallback-brand">{activeCard.brand}</span>
                        <span className="image-fallback-note">
                          {activeCard.name} · Photo unavailable
                        </span>
                      </div>
                    ) : (
                      <img
                        className="card-image"
                        src={activeCard.imageUrl}
                        alt={`${activeCard.brand} ${activeCard.name}`}
                        draggable={false}
                        onError={() =>
                          setBrokenImages((prev) => ({
                            ...prev,
                            [activeCard.id]: true,
                          }))
                        }
                      />
                    )}
                    {activeCard.isDemo && <span className="demo-pill">FIXTURE</span>}
                    {activeCard.lookLabel && (
                      <span className="photo-caption">{activeCard.lookLabel}</span>
                    )}
                    <div
                      className="decision-badge decision-badge--like"
                      style={{ opacity: likeOpacity }}
                      aria-hidden="true"
                    >
                      ♥ LIKE
                    </div>
                    <div
                      className="decision-badge decision-badge--pass"
                      style={{ opacity: passOpacity }}
                      aria-hidden="true"
                    >
                      × PASS
                    </div>
                  </div>

                  {/* Two-Column Specification Block (Baseline-Aligned) */}
                  <div className="card-meta">
                    <div className="meta-left">
                      <p className="brand-name">
                        {splitBrandLines(activeCard.brand).map((line, idx) => (
                          <React.Fragment key={idx}>
                            {idx > 0 && <br />}
                            {line}
                          </React.Fragment>
                        ))}
                      </p>
                      <p className="garment-price">
                        {formatPrice(activeCard.priceCents, activeCard.currency)}
                      </p>
                    </div>
                    <div className="meta-right">
                      <h2 className="garment-title">{activeCard.name}</h2>
                      <a
                        className="retailer-link"
                        href={activeCard.canonicalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onPointerDown={(e) => e.stopPropagation()}
                        title={`Opens ${activeCard.retailer} in a new tab`}
                      >
                        <span>
                          {formatRetailerHost(
                            activeCard.canonicalUrl,
                            activeCard.retailer
                          )}
                        </span>
                        <span aria-hidden="true">↗</span>
                      </a>
                    </div>
                  </div>
                </article>
              </div>

              {/* Three Rectangular Action Buttons matching [UNDO] [× PASS] [♥ LIKE] */}
              <div className="action-row">
                <button
                  type="button"
                  className="forme-btn forme-btn--outline"
                  disabled={!canUndo || isBusy}
                  onClick={handleUndo}
                  aria-label="Undo previous swipe"
                >
                  UNDO
                </button>
                <button
                  type="button"
                  className="forme-btn forme-btn--outline"
                  disabled={isBusy}
                  onClick={() => commitSwipe("pass")}
                  aria-label="Pass on this clothing piece"
                >
                  <span aria-hidden="true">×</span> PASS
                </button>
                <button
                  type="button"
                  className="forme-btn forme-btn--solid"
                  disabled={isBusy}
                  onClick={() => commitSwipe("like")}
                  aria-label="Like this clothing piece"
                >
                  <span aria-hidden="true">♥</span> LIKE
                </button>
              </div>
            </>
          ) : (
            /* Empty / End-of-Deck / No-Match State */
            <section className="summary-view" aria-label="Deck status">
              <div className="summary-head">
                <p className="section-num">
                  {activeFilters ? "(STYLIST FILTER)" : "(EDIT COMPLETE)"}
                </p>
                <h2 className="summary-heading">
                  {activeFilters
                    ? "NO CATALOG MATCHES."
                    : user
                      ? "YOU SAW THE FULL EDIT."
                      : `${guestLiked.length} ${guestLiked.length === 1 ? "PIECE" : "PIECES"} SAVED.`}
                </h2>
                <p className="summary-copy">
                  {activeFilters
                    ? "No active catalog pieces matched that exact budget and filter. Clear the filter to return to Discover."
                    : user
                      ? `You have ${savedCount} saved ${savedCount === 1 ? "piece" : "pieces"}. Review your Saved edit or undo your last swipe.`
                      : "Create a free account to persist your likes across sessions and personalize rankings."}
                </p>
              </div>

              {!user && !activeFilters && guestLiked.length > 0 && (
                <ul className="saved-list">
                  {guestLiked.map((card) => (
                    <li key={card.id} className="saved-item">
                      <img
                        className="saved-thumb"
                        src={card.imageUrl}
                        alt={card.name}
                      />
                      <div className="saved-meta">
                        <div className="saved-top">
                          <span className="saved-brand">{card.brand}</span>
                          <span className="saved-price">
                            {formatPrice(card.priceCents, card.currency)}
                          </span>
                        </div>
                        <p className="saved-name">{card.name}</p>
                        <a
                          className="retailer-link"
                          href={card.canonicalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <span>
                            {formatRetailerHost(card.canonicalUrl, card.retailer)}
                          </span>
                          <span aria-hidden="true">↗</span>
                        </a>
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              {(!activeFilters && user) || (activeFilters && deck.length === 0) ? (
                <div className="summary-empty">
                  {activeFilters
                    ? "TRY A BROADER BUDGET OR CLEAR THE STYLIST FILTER."
                    : "ALL ACTIVE CATALOG ITEMS REVIEWED. CHECK SAVED OR IMPORT MORE CSV ITEMS."}
                </div>
              ) : null}

              <div className="summary-controls">
                <button
                  type="button"
                  className="forme-btn forme-btn--outline"
                  disabled={!canUndo || isBusy}
                  onClick={handleUndo}
                >
                  UNDO
                </button>
                {activeFilters ? (
                  <button
                    type="button"
                    className="forme-btn forme-btn--solid"
                    onClick={clearStylistFilter}
                  >
                    CLEAR FILTER →
                  </button>
                ) : user ? (
                  <Link href="/saved" className="forme-btn forme-btn--solid">
                    OPEN SAVED ({savedCount}) →
                  </Link>
                ) : (
                  <button
                    type="button"
                    className="forme-btn forme-btn--solid"
                    onClick={handleRestartGuest}
                  >
                    SWIPE AGAIN →
                  </button>
                )}
              </div>
            </section>
          )}
        </div>
      </section>

      <footer className="bottom-note">
        <span>
          {mode === "fixtures"
            ? "FIXTURE PREVIEW · BRANDS SHOWN ARE ILLUSTRATIVE."
            : "CATALOG LIVE · PRICES CHECKED AT IMPORT."}
        </span>
        <span>{user ? user.email.toUpperCase() : "GUEST PREVIEW"}</span>
      </footer>
    </main>
  );
}
