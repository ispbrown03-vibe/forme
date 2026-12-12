"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { formatPrice, formatRetailerHost } from "@/lib/fixtures";
import { ProductImage } from "./ProductImage";
import { resolveRetailerSizeMatch } from "@/lib/size-charts";
import type { AuthUser, PassReason, Product, StylistFilters } from "@/lib/types";

const MAX_DAILY_DECK = 20;

const PASS_REASON_OPTIONS: Array<{ value: PassReason; label: string; hint: string }> = [
  { value: "wrong_color", label: "Wrong Color", hint: "Show less of this color" },
  { value: "wrong_category", label: "Wrong Category", hint: "Block this category for this session" },
  { value: "wrong_style", label: "Not my style / silhouette", hint: "Adjust aesthetic & silhouette" },
  { value: "wrong_fit", label: "Wrong fit", hint: "Adjust cut & proportions" },
  { value: "too_expensive", label: "Too Expensive", hint: "Penalize this price bracket" },
  { value: "wrong_season", label: "Wrong Season / Occasion", hint: "Adjust season & occasion fit" },
  { value: "not_for_me", label: "Just not for me", hint: "Keep brand, refine taste" },
];

interface LookSlot {
  slot: string;
  label: string;
  category: string;
  candidates: Product[];
  lowestCatalogPriceCents?: number;
}

interface LookSession {
  budgetCents: number;
  slots: LookSlot[];
  slotIndex: number;
  passedIds: string[];
  added: Array<{ slot: string; label: string; product: Product }>;
  missing: Array<{ slot: string; label: string; reason: string }>;
  history: Array<{
    slotIndex: number;
    passedIds: string[];
    added: Array<{ slot: string; label: string; product: Product }>;
    missing: Array<{ slot: string; label: string; reason: string }>;
  }>;
  databaseMode: "neon-postgres" | "local-store";
}

interface DiscoveryAppProps {
  initialUser: AuthUser | null;
  initialDeck: Product[];
  initialMode: "live-catalog" | "fixtures";
  initialTotalCatalog: number;
  initialSavedCount: number;
  initialSavedItems?: Product[];
  initialLastDecisionId: string | null;
  initialBoardStatus: "none" | "skipped" | "analyzed";
  initialPreferredSize?: string;
  initialMaxBudgetCents?: number | null;
  initialActiveSeason?: "winter" | "spring" | "summer" | "fall";
  initialPreferredColors?: string[];
  initialPreferFastDelivery?: boolean;
  initialHasSubmittedFeedback?: boolean;
  initialEmptyReason?: string | null;
  initialNextPageToken?: string | null;
  initialHasMore?: boolean;
  initialDailySwipesUsed?: number;
  initialDailySwipeLimit?: number;
  initialDailyResetAt?: string | null;
  openLookInitially?: boolean;
}

function splitBrandLines(brand: string): string[] {
  const words = brand.trim().split(/\s+/);
  if (words.length <= 1) return [brand];
  return [words[0], words.slice(1).join(" ")];
}

function findNextPlayableSlot(
  slots: LookSlot[],
  startIndex: number,
  remainingCents: number,
  passedIds: string[],
  addedIds: Set<string>,
  existingMissing: Array<{ slot: string; label: string; reason: string }>
): {
  slotIndex: number;
  candidate: Product | null;
  missing: Array<{ slot: string; label: string; reason: string }>;
} {
  const nextMissing = [...existingMissing];
  const passedSet = new Set(passedIds);

  for (let i = startIndex; i < slots.length; i += 1) {
    const s = slots[i];
    const eligible = s.candidates.filter(
      (p) =>
        p.priceCents <= remainingCents &&
        !passedSet.has(p.id) &&
        !addedIds.has(p.id)
    );
    if (eligible.length > 0) {
      return { slotIndex: i, candidate: eligible[0], missing: nextMissing };
    }
    if (!nextMissing.some((m) => m.slot === s.slot)) {
      const reason =
        s.candidates.length === 0
          ? `No "${s.category}" in catalog (live discovery not wired)`
          : s.lowestCatalogPriceCents && s.lowestCatalogPriceCents > remainingCents
            ? `Lowest catalog match is ${formatPrice(s.lowestCatalogPriceCents)} (over ${formatPrice(remainingCents)} left)`
            : "No more catalog options within remaining budget";
      nextMissing.push({ slot: s.slot, label: s.label, reason });
    }
  }

  return { slotIndex: slots.length, candidate: null, missing: nextMissing };
}

export default function DiscoveryApp({
  initialUser,
  initialDeck,
  initialMode,
  initialTotalCatalog,
  initialSavedCount,
  initialSavedItems = [],
  initialLastDecisionId,
  initialBoardStatus,
  initialPreferredSize = "",
  initialMaxBudgetCents = null,
  initialActiveSeason = "winter",
  initialPreferredColors = [],
  initialPreferFastDelivery = false,
  initialHasSubmittedFeedback = false,
  initialEmptyReason = null,
  initialNextPageToken = null,
  initialHasMore = true,
  initialDailySwipesUsed = 0,
  initialDailySwipeLimit = MAX_DAILY_DECK,
  initialDailyResetAt = null,
  openLookInitially = false,
}: DiscoveryAppProps) {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(initialUser);
  const [deck, setDeck] = useState<Product[]>(initialDeck);
  const [batchTotal, setBatchTotal] = useState<number>(initialDeck.length);
  const [shownIds, setShownIds] = useState<string[]>(() =>
    initialDeck.map((p) => p.id)
  );
  const shownIdsRef = useRef<string[]>(initialDeck.map((p) => p.id));
  const swipedIdsRef = useRef<Set<string>>(new Set());
  const blockedCategoriesRef = useRef<string[]>([]);
  const [batchOffset, setBatchOffset] = useState<number>(0);
  const [swipedInSession, setSwipedInSession] = useState<number>(initialDailySwipesUsed);
  const [dailySwipeLimit] = useState<number>(initialDailySwipeLimit);
  const [dailyResetAt, setDailyResetAt] = useState<string | null>(initialDailyResetAt);
  const [refreshingDeck, setRefreshingDeck] = useState<boolean>(false);
  const [pendingPassCard, setPendingPassCard] = useState<Product | null>(null);
  const [selectedPassReasons, setSelectedPassReasons] = useState<PassReason[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | null>(initialNextPageToken);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  const [hasMoreItems, setHasMoreItems] = useState<boolean>(initialHasMore);
  const prefetchingRef = useRef<boolean>(false);
  const [savedItems, setSavedItems] = useState<Product[]>(initialSavedItems);
  const [preferredSize, setPreferredSize] = useState<string>(initialPreferredSize);
  const [maxBudgetCents, setMaxBudgetCents] = useState<number | null>(
    initialMaxBudgetCents
  );
  const [activeSeason] = useState<string>(initialActiveSeason);
  const [preferredColors] = useState<string[]>(initialPreferredColors);
  const [preferFastDelivery] = useState<boolean>(initialPreferFastDelivery);
  const [colorsBroadened, setColorsBroadened] = useState<boolean>(false);
  const [feedbackSubmitted, setFeedbackSubmitted] = useState<boolean>(
    initialHasSubmittedFeedback
  );
  const [feedbackSkipped, setFeedbackSkipped] = useState<boolean>(false);
  const [reviewAutoOpen, setReviewAutoOpen] = useState<boolean>(false);
  const [fbWouldBuy, setFbWouldBuy] = useState<"yes" | "maybe" | "no" | "">("");
  const [fbStyleDetection, setFbStyleDetection] = useState<
    "not_well" | "somewhat_well" | "very_well" | ""
  >("");
  const [fbWouldRecommend, setFbWouldRecommend] = useState<"yes" | "maybe" | "no" | "">("");
  const [fbComments, setFbComments] = useState<string>("");
  const [fbSaving, setFbSaving] = useState<boolean>(false);
  const [fbSkipping, setFbSkipping] = useState<boolean>(false);
  const [fbError, setFbError] = useState<string | null>(null);
  const [fbThankYou, setFbThankYou] = useState<boolean>(false);
  const [emptyReason, setEmptyReason] = useState<string | null>(initialEmptyReason);
  const [mode, setMode] = useState<"live-catalog" | "fixtures">(initialMode);
  const [totalCatalog, setTotalCatalog] = useState<number>(initialTotalCatalog);
  const [savedCount, setSavedCount] = useState<number>(initialSavedCount);
  const [lastDecisionId, setLastDecisionId] = useState<string | null>(
    initialLastDecisionId
  );

  // Sync saved count from server & resume exact card when returning from /saved
  useEffect(() => {
    if (!user) return;
    const sessionKey = `dressvo:discover-session:${user.id}`;
    const profileSig = `${initialPreferredSize}|${initialMaxBudgetCents ?? ""}|${initialActiveSeason}|${initialPreferredColors.join(",")}|${initialPreferFastDelivery ? "1" : "0"}|${initialBoardStatus}`;

    try {
      const raw = window.sessionStorage.getItem(sessionKey);
      if (raw) {
        const saved = JSON.parse(raw) as {
          profileSig?: string;
          deck?: Product[];
          batchTotal?: number;
          shownIds?: string[];
          batchOffset?: number;
          nextPageToken?: string | null;
        };
        if (
          saved.profileSig === profileSig &&
          Array.isArray(saved.deck) &&
          saved.deck.length >= initialDeck.length &&
          saved.deck.length > 0
        ) {
          setDeck(saved.deck);
          if (typeof saved.batchTotal === "number" && saved.batchTotal >= saved.deck.length) {
            setBatchTotal(saved.batchTotal);
          }
          if (Array.isArray(saved.shownIds)) {
            shownIdsRef.current = saved.shownIds;
            setShownIds(saved.shownIds);
          }
          if (typeof saved.batchOffset === "number") {
            setBatchOffset(saved.batchOffset);
          }
          if (typeof saved.nextPageToken === "string") {
            setNextPageToken(saved.nextPageToken);
          }
        }
      }
      const cachedCount = window.sessionStorage.getItem(`dressvo:savedCount:${user.id}`);
      if (cachedCount !== null && /^\d+$/.test(cachedCount)) {
        setSavedCount(Number(cachedCount));
      }
    } catch {
      // Ignore storage errors
    }

    let cancelled = false;
    fetch("/api/saved", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (cancelled || !d || typeof d.count !== "number") return;
        setSavedCount(d.count);
        if (Array.isArray(d.items)) {
          setSavedItems(d.items.slice(0, 10));
        }
        try {
          window.sessionStorage.setItem(`dressvo:savedCount:${user.id}`, String(d.count));
        } catch {
          // Ignore
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [
    user,
    initialPreferredSize,
    initialMaxBudgetCents,
    initialActiveSeason,
    initialPreferredColors,
    initialPreferFastDelivery,
    initialBoardStatus,
  ]);

  const handleSubmitFeedback = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!user || fbSaving) return;
    if (!fbWouldBuy || !fbStyleDetection || !fbWouldRecommend) {
      setFbError("Please choose an option for each of the 3 quick questions, or tap Skip.");
      return;
    }
    setFbSaving(true);
    setFbError(null);
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "submit",
          wouldBuy: fbWouldBuy,
          styleDetection: fbStyleDetection,
          wouldRecommend: fbWouldRecommend,
          comments: fbComments.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFbError(data.error || "Could not save feedback right now. Your answers are preserved—tap Retry.");
        return;
      }
      setFeedbackSubmitted(true);
      setFbThankYou(true);
      window.setTimeout(() => {
        router.push("/saved");
        router.refresh();
      }, 650);
    } catch {
      setFbError("Network error saving feedback. Your answers are preserved—tap Retry.");
    } finally {
      setFbSaving(false);
    }
  };

  const handleSkipFeedback = async () => {
    if (!user || fbSkipping) return;
    setFbSkipping(true);
    setFbError(null);
    try {
      await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "skip" }),
      });
    } catch {
      // Proceed to Saved even if dismiss beacon hiccups
    } finally {
      setFeedbackSkipped(true);
      setFeedbackSubmitted(true);
      setReviewAutoOpen(false);
      setFbSkipping(false);
      router.push("/saved");
      router.refresh();
    }
  };

  const trackRetailerClick = useCallback(() => {
    if (!user) return;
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
  }, [user]);

  const [guestHistory, setGuestHistory] = useState<
    Array<{ product: Product; decision: "like" | "pass" }>
  >([]);

  const [statusText, setStatusText] = useState<string>("SWIPE TO TEACH IT");
  const [exitDir, setExitDir] = useState<"like" | "pass" | null>(null);
  const [savedPulse, setSavedPulse] = useState<boolean>(false);
  const [isBusy, setIsBusy] = useState<boolean>(false);
  const [writeError, setWriteError] = useState<{
    message: string;
    productId: string;
    decision: "like" | "pass";
    requestId: string;
  } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState<boolean>(false);

  // Stylist Search state
  const [stylistQuery, setStylistQuery] = useState<string>("");
  const [stylistLoading, setStylistLoading] = useState<boolean>(false);
  const [stylistError, setStylistError] = useState<string | null>(null);
  const [activeFilters, setActiveFilters] = useState<StylistFilters | null>(null);
  const [preSearchDeck, setPreSearchDeck] = useState<Product[] | null>(null);

  // Shop a Look inside Discover
  const [lookDrawerOpen, setLookDrawerOpen] = useState<boolean>(openLookInitially);
  const [lookBudgetInput, setLookBudgetInput] = useState<string>("300");
  const [lookFile, setLookFile] = useState<File | null>(null);
  const [lookLoading, setLookLoading] = useState<boolean>(false);
  const [lookSession, setLookSession] = useState<LookSession | null>(null);

  // Persist current finite batch & card position so Saved -> Discover resumes on the exact same card
  useEffect(() => {
    if (!user || activeFilters || lookSession) return;
    const sessionKey = `dressvo:discover-session:${user.id}`;
    const profileSig = `${preferredSize}|${maxBudgetCents ?? ""}|${activeSeason}|${preferredColors.join(",")}|${preferFastDelivery ? "1" : "0"}|${initialBoardStatus}`;
    try {
      window.sessionStorage.setItem(
        sessionKey,
        JSON.stringify({
          profileSig,
          deck,
          batchTotal,
          shownIds,
          batchOffset,
        })
      );
      window.sessionStorage.setItem(`dressvo:savedCount:${user.id}`, String(savedCount));
    } catch {
      // Ignore storage errors
    }
  }, [
    user,
    activeFilters,
    lookSession,
    preferredSize,
    maxBudgetCents,
    initialBoardStatus,
    deck,
    batchTotal,
    shownIds,
    batchOffset,
    savedCount,
  ]);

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

  // Compute current card for either Look Mode or Regular Discover Mode
  const lookTotalCents = lookSession
    ? lookSession.added.reduce((sum, a) => sum + a.product.priceCents, 0)
    : 0;
  const lookRemainingCents = lookSession
    ? Math.max(0, lookSession.budgetCents - lookTotalCents)
    : 0;

  const currentLookCandidate: Product | null = (() => {
    if (!lookSession || lookSession.slotIndex >= lookSession.slots.length) {
      return null;
    }
    const slot = lookSession.slots[lookSession.slotIndex];
    const passedSet = new Set(lookSession.passedIds);
    const addedSet = new Set(lookSession.added.map((a) => a.product.id));
    return (
      slot.candidates.find(
        (p) =>
          p.priceCents <= lookRemainingCents &&
          !passedSet.has(p.id) &&
          !addedSet.has(p.id)
      ) ?? null
    );
  })();

  const reachedDailyCap = Boolean(user && !activeFilters && !lookSession && swipedInSession >= dailySwipeLimit);
  const activeCard = lookSession
    ? currentLookCandidate
    : reachedDailyCap
      ? null
      : deck[0] ?? null;

  const displayTotal = lookSession
    ? lookSession.slots.length
    : activeFilters
      ? deck.length
      : user
        ? dailySwipeLimit
        : initialDeck.length;

  const swipedIndex = lookSession
    ? Math.min(lookSession.slotIndex + 1, lookSession.slots.length)
    : displayTotal === 0
      ? 0
      : activeFilters
        ? 1
        : user
          ? Math.min(dailySwipeLimit, swipedInSession + 1)
          : Math.min(initialDeck.length, guestHistory.length + 1);

  const canUndo = lookSession
    ? lookSession.history.length > 0
    : user
      ? Boolean(lastDecisionId)
      : guestHistory.length > 0;

  const triggerSavedPulse = useCallback(() => {
    setSavedPulse(true);
    window.setTimeout(() => setSavedPulse(false), 260);
  }, []);

  const startLookSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (lookLoading) return;
    setLookLoading(true);
    setNotice(null);
    setWriteError(null);

    try {
      let res: Response;
      if (lookFile) {
        const formData = new FormData();
        formData.append("budgetUsd", lookBudgetInput);
        formData.append("image", lookFile);
        res = await fetch("/api/look", { method: "POST", body: formData });
      } else {
        res = await fetch("/api/look", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            budgetUsd: Number(lookBudgetInput) || 300,
            referenceName: "Outfit reference",
          }),
        });
      }
      const data = await res.json();
      if (!res.ok) {
        setNotice(data.error || "Could not start Shop a Look.");
        setLookLoading(false);
        return;
      }

      const initialStep = findNextPlayableSlot(
        data.slots,
        0,
        data.budgetCents,
        [],
        new Set(),
        []
      );

      setLookSession({
        budgetCents: data.budgetCents,
        slots: data.slots,
        slotIndex: initialStep.slotIndex,
        passedIds: [],
        added: [],
        missing: initialStep.missing,
        history: [],
        databaseMode: data.runtime?.databaseMode || "local-store",
      });
      setLookDrawerOpen(false);
      setActiveFilters(null);
      setStatusText(
        initialStep.candidate
          ? `LOOK · ${data.slots[initialStep.slotIndex].label.toUpperCase()}`
          : "LOOK COMPLETE"
      );
    } catch {
      setNotice("Network error starting Shop a Look.");
    } finally {
      setLookLoading(false);
    }
  };

  const exitLookMode = () => {
    setLookSession(null);
    setLookDrawerOpen(false);
    setStatusText("SWIPE TO TEACH IT");
    setNotice(null);
  };

  const commitSwipe = useCallback(
    async (
      decision: "like" | "pass",
      retryContext?: { productId: string; requestId: string },
      passReasons?: PassReason[]
    ) => {
      if (isBusy) return;

      // SHOP A LOOK MODE inside Discover
      if (lookSession) {
        const candidate = currentLookCandidate;
        if (!candidate) return;
        const currentSlot = lookSession.slots[lookSession.slotIndex];
        setIsBusy(true);
        setExitDir(decision);
        if (decision === "like") triggerSavedPulse();

        window.setTimeout(() => {
          const snapshot = {
            slotIndex: lookSession.slotIndex,
            passedIds: [...lookSession.passedIds],
            added: [...lookSession.added],
            missing: [...lookSession.missing],
          };

          if (decision === "like") {
            const nextAdded = [
              ...lookSession.added,
              { slot: currentSlot.slot, label: currentSlot.label, product: candidate },
            ];
            const nextSpent = nextAdded.reduce((s, a) => s + a.product.priceCents, 0);
            const nextRemaining = Math.max(0, lookSession.budgetCents - nextSpent);
            const nextStep = findNextPlayableSlot(
              lookSession.slots,
              lookSession.slotIndex + 1,
              nextRemaining,
              lookSession.passedIds,
              new Set(nextAdded.map((a) => a.product.id)),
              lookSession.missing
            );
            setLookSession({
              ...lookSession,
              slotIndex: nextStep.slotIndex,
              added: nextAdded,
              missing: nextStep.missing,
              history: [...lookSession.history, snapshot],
            });
            setStatusText(
              nextStep.candidate
                ? `LOOK · ${lookSession.slots[nextStep.slotIndex].label.toUpperCase()}`
                : "LOOK SUMMARY"
            );
          } else {
            const nextPassed = [...lookSession.passedIds, candidate.id];
            const nextStep = findNextPlayableSlot(
              lookSession.slots,
              lookSession.slotIndex,
              lookRemainingCents,
              nextPassed,
              new Set(lookSession.added.map((a) => a.product.id)),
              lookSession.missing
            );
            setLookSession({
              ...lookSession,
              slotIndex: nextStep.slotIndex,
              passedIds: nextPassed,
              missing: nextStep.missing,
              history: [...lookSession.history, snapshot],
            });
            setStatusText(
              nextStep.candidate
                ? `LOOK · ${lookSession.slots[nextStep.slotIndex].label.toUpperCase()}`
                : "LOOK SUMMARY"
            );
          }

          setExitDir(null);
          setDragDx(0);
          setIsBusy(false);
        }, 200);
        return;
      }

      // REGULAR DISCOVER MODE
      const target = retryContext
        ? deck.find((p) => p.id === retryContext.productId) ?? activeCard
        : activeCard;
      if (!target) return;

      setWriteError(null);
      setNotice(null);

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
            ...(decision === "pass" && passReasons && passReasons.length > 0
              ? { passReasons }
              : {}),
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
          if (decision === "like") {
            setSavedItems((prev) =>
              prev.some((p) => p.id === target.id) ? prev : [target, ...prev]
            );
          }
          if (activeFilters) {
            setDeck((prev) => prev.filter((p) => p.id !== target.id));
            setPreSearchDeck((prev) =>
              prev ? prev.filter((p) => p.id !== target.id) : prev
            );
          } else {
            // 20-swipe 24-hour daily limit: sync count from server & pop swiped card
            swipedIdsRef.current.add(target.id);
            if (!shownIdsRef.current.includes(target.id)) {
              shownIdsRef.current = [...shownIdsRef.current, target.id];
            }
            if (typeof data.dailySwipesUsed === "number") {
              setSwipedInSession(data.dailySwipesUsed);
            } else {
              setSwipedInSession((c) => c + 1);
            }
            if (typeof data.dailyResetAt === "string") {
              setDailyResetAt(data.dailyResetAt);
            }
            setDeck((prev) => {
              const remaining = prev.filter((p) => p.id !== target.id);
              if (
                remaining.length === 0 &&
                !hasMoreItems &&
                !feedbackSubmitted &&
                !feedbackSkipped
              ) {
                setReviewAutoOpen(true);
              }
              return remaining;
            });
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
    [
      activeCard,
      activeFilters,
      currentLookCandidate,
      deck,
      isBusy,
      lookRemainingCents,
      lookSession,
      triggerSavedPulse,
      user,
    ]
  );

  const handleUndo = useCallback(async () => {
    if (isBusy || !canUndo) return;
    setWriteError(null);
    setNotice(null);

    if (lookSession) {
      const prev = lookSession.history[lookSession.history.length - 1];
      if (!prev) return;
      setLookSession({
        ...lookSession,
        slotIndex: prev.slotIndex,
        passedIds: prev.passedIds,
        added: prev.added,
        missing: prev.missing,
        history: lookSession.history.slice(0, -1),
      });
      setStatusText(
        `LOOK · ${lookSession.slots[prev.slotIndex]?.label.toUpperCase() || "UNDONE"}`
      );
      setNotice("Reversed last Look choice.");
      return;
    }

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
      setSwipedInSession((c) => Math.max(0, c - 1));
      if (data.undone?.decision === "like") {
        setSavedItems((prev) => prev.filter((p) => p.id !== data.undone.productId));
      }
      if (data.undoneProduct) {
        setDeck((prev) => [
          data.undoneProduct,
          ...prev.filter((p) => p.id !== data.undoneProduct.id),
        ]);
      } else {
        setDeck(data.deck);
      }
      setActiveFilters(null);
      setPreSearchDeck(null);
      setStatusText("UNDONE");
      setNotice("Last swipe undone.");
    } catch {
      setNotice("Could not reach the server to undo. Try again.");
    } finally {
      setIsBusy(false);
    }
  }, [canUndo, guestHistory, isBusy, lastDecisionId, lookSession, user]);

  // Keep shownIdsRef synced so pagination always excludes every previously shown product
  useEffect(() => {
    shownIdsRef.current = shownIds;
  }, [shownIds]);

  const initiatePass = useCallback(() => {
    if (isBusy || !activeCard) return;
    if (lookSession || !user) {
      void commitSwipe("pass");
      return;
    }
    setDragDx(0);
    setSelectedPassReasons([]);
    setPendingPassCard(activeCard);
  }, [activeCard, commitSwipe, isBusy, lookSession, user]);

  const togglePassReason = useCallback((reason: PassReason) => {
    setSelectedPassReasons((prev) =>
      prev.includes(reason) ? prev.filter((r) => r !== reason) : [...prev, reason]
    );
  }, []);

  const submitPassReasons = useCallback(() => {
    const reasons: PassReason[] =
      selectedPassReasons.length > 0 ? selectedPassReasons : ["not_for_me"];
    const passedCard = pendingPassCard;
    setPendingPassCard(null);
    setSelectedPassReasons([]);

    // Hard "Wrong Category" Block: permanently exclude this category for the session
    // and purge any queued cards of that category immediately from the deck
    if (passedCard && reasons.includes("wrong_category")) {
      const cat = passedCard.category.trim().toLowerCase();
      const isBlazer = /\bblazer\b/i.test(passedCard.name);
      const toBlock = [cat, ...(isBlazer ? ["blazers"] : [])].filter(Boolean);
      blockedCategoriesRef.current = Array.from(
        new Set([...blockedCategoriesRef.current, ...toBlock])
      );
      setDeck((prev) =>
        prev.filter((p) => {
          if (p.id === passedCard.id) return true; // commitSwipe pops it after animation
          const pCat = p.category.trim().toLowerCase();
          const pBlazer = /\bblazer\b/i.test(p.name);
          if (toBlock.includes(pCat)) return false;
          if (toBlock.includes("blazers") && pBlazer) return false;
          return true;
        })
      );
    }

    void commitSwipe("pass", undefined, reasons);
  }, [commitSwipe, pendingPassCard, selectedPassReasons]);

  const handleRefreshDeck = useCallback(async () => {
    if (!user || refreshingDeck || loadingMore || reachedDailyCap) return;
    setRefreshingDeck(true);
    setNotice(null);
    setWriteError(null);
    setStatusText("REFRESHING DECK...");
    try {
      const nextPage = batchOffset + 1;
      const excludeAll = Array.from(
        new Set([...shownIdsRef.current, ...Array.from(swipedIdsRef.current)])
      );
      const res = await fetch("/api/discover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          page: nextPage,
          offset: nextPage,
          batchOffset: nextPage,
          pageToken: null,
          excludeIds: excludeAll,
          blockedCategories: blockedCategoriesRef.current,
          forceLiveSearch: true,
          broadenColors: colorsBroadened,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNotice(data.error || "Could not refresh deck right now.");
        setStatusText("SWIPE TO TEACH IT");
        return;
      }
      if (typeof data.dailySwipesUsed === "number") {
        setSwipedInSession(data.dailySwipesUsed);
      }
      if (typeof data.dailyResetAt === "string") {
        setDailyResetAt(data.dailyResetAt);
      }
      const incoming: Product[] = Array.isArray(data.deck) ? data.deck : [];
      const alreadySwiped = swipedIdsRef.current;
      const freshDeck = incoming.filter((p) => !alreadySwiped.has(p.id));
      const newToken =
        typeof data.nextPageToken === "string" && data.nextPageToken.trim()
          ? data.nextPageToken.trim()
          : null;
      setBatchOffset(nextPage);
      setNextPageToken(newToken);
      const nextShown = Array.from(
        new Set([...shownIdsRef.current, ...freshDeck.map((p) => p.id)])
      );
      shownIdsRef.current = nextShown;
      setShownIds(nextShown);
      setDeck(freshDeck);
      setBatchTotal(freshDeck.length);
      setHasMoreItems(data.hasMore !== false);
      setEmptyReason(data.emptyReason ?? null);
      setStatusText(
        freshDeck.length > 0
          ? `FRESH DECK · ${freshDeck.length} ITEMS`
          : "NO MORE MATCHES"
      );
    } catch {
      setNotice("Network error while refreshing deck.");
      setStatusText("SWIPE TO TEACH IT");
    } finally {
      setRefreshingDeck(false);
    }
  }, [batchOffset, colorsBroadened, loadingMore, reachedDailyCap, refreshingDeck, user]);

  // Endless feed (within 20-swipe daily limit): prefetch next batch when <= 4 cards remain
  const prefetchNextBatch = useCallback(async () => {
    if (
      !user ||
      activeFilters ||
      lookSession ||
      prefetchingRef.current ||
      loadingMore ||
      !hasMoreItems ||
      shownIdsRef.current.length >= MAX_DAILY_DECK
    ) {
      return;
    }
    prefetchingRef.current = true;
    try {
      let currentPage = batchOffset;
      let currentToken = nextPageToken;

      for (let attempt = 0; attempt < 3; attempt += 1) {
        const nextPage = currentPage + 1;
        const excludeAll = Array.from(
          new Set([...shownIdsRef.current, ...Array.from(swipedIdsRef.current)])
        );
        const res = await fetch("/api/discover", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            page: nextPage,
            offset: nextPage,
            batchOffset: nextPage,
            pageToken: currentToken,
            excludeIds: excludeAll,
            blockedCategories: blockedCategoriesRef.current,
            forceLiveSearch: true,
            broadenColors: colorsBroadened,
          }),
        });
        if (!res.ok) return;
        const data = await res.json();
        const incoming: Product[] = Array.isArray(data.deck) ? data.deck : [];
        const newToken =
          typeof data.nextPageToken === "string" && data.nextPageToken.trim()
            ? data.nextPageToken.trim()
            : null;
        currentPage = nextPage;
        setBatchOffset(nextPage);

        const alreadyShown = new Set([
          ...shownIdsRef.current,
          ...Array.from(swipedIdsRef.current),
        ]);
        const remainingAllowance = Math.max(0, MAX_DAILY_DECK - shownIdsRef.current.length);
        const uniqueIncoming = incoming
          .filter((p) => !alreadyShown.has(p.id))
          .slice(0, remainingAllowance);

        if (uniqueIncoming.length > 0) {
          setNextPageToken(newToken);
          const nextShown = Array.from(
            new Set([...shownIdsRef.current, ...uniqueIncoming.map((p) => p.id)])
          );
          shownIdsRef.current = nextShown;
          setShownIds(nextShown);
          setDeck((prev) => {
            const existingIds = new Set(prev.map((p) => p.id));
            const fresh = uniqueIncoming.filter(
              (p) => !existingIds.has(p.id) && !swipedIdsRef.current.has(p.id)
            );
            if (fresh.length === 0) return prev;
            setBatchTotal((bt) => bt + fresh.length);
            return [...prev, ...fresh];
          });
          setHasMoreItems(
            nextShown.length < MAX_DAILY_DECK && (data.hasMore !== false || Boolean(newToken))
          );
          if (typeof data.totalCatalog === "number") {
            setTotalCatalog(data.totalCatalog);
          }
          return;
        }

        // Page returned only already-seen items: force-advance immediately to next_page_token or next brand/Tier 2 page
        currentToken = newToken && newToken !== currentToken ? newToken : null;
        setNextPageToken(currentToken);
        if (!currentToken && nextPage >= 12) {
          setHasMoreItems(false);
          return;
        }
      }
    } catch {
      // Background prefetch errors must never interrupt swiping
    } finally {
      prefetchingRef.current = false;
    }
  }, [
    activeFilters,
    batchOffset,
    colorsBroadened,
    hasMoreItems,
    loadingMore,
    lookSession,
    nextPageToken,
    user,
  ]);

  useEffect(() => {
    if (!user || activeFilters || lookSession) return;
    if (deck.length <= 4 && hasMoreItems) {
      void prefetchNextBatch();
    }
  }, [activeFilters, deck.length, hasMoreItems, lookSession, prefetchNextBatch, user]);

  const handleShowMore = useCallback(
    async (broaden = false) => {
      if (!user || loadingMore) return;
      setLoadingMore(true);
      setNotice(null);
      setWriteError(null);
      setStatusText(broaden ? "BROADENING COLORS..." : "FINDING MORE MATCHES...");
      try {
        const nextPage = batchOffset + 1;
        const useBroaden = broaden || colorsBroadened;
        const res = await fetch("/api/discover", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            page: nextPage,
            offset: nextPage,
            batchOffset: nextPage,
            pageToken: nextPageToken,
            excludeIds: shownIdsRef.current,
            forceLiveSearch: true,
            broadenColors: useBroaden,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setNotice(data.error || "Could not load more verified matches right now.");
          setStatusText("SWIPE TO TEACH IT");
          return;
        }
        if (broaden) {
          setColorsBroadened(true);
          setHasMoreItems(true);
        }
        const nextDeck: Product[] = Array.isArray(data.deck) ? data.deck : [];
        const newToken =
          typeof data.nextPageToken === "string" && data.nextPageToken.trim()
            ? data.nextPageToken.trim()
            : null;
        setBatchOffset(nextPage);
        setNextPageToken(newToken);
        const alreadyShown = new Set(shownIdsRef.current);
        const uniqueNext = nextDeck.filter((p) => !alreadyShown.has(p.id));
        const nextShown = Array.from(
          new Set([...shownIdsRef.current, ...uniqueNext.map((p) => p.id)])
        );
        shownIdsRef.current = nextShown;
        setShownIds(nextShown);
        setDeck((prev) => {
          const existingIds = new Set(prev.map((p) => p.id));
          const fresh = uniqueNext.filter((p) => !existingIds.has(p.id));
          return [...prev, ...fresh];
        });
        setBatchTotal((bt) => bt + uniqueNext.length);
        setHasMoreItems(data.hasMore !== false && (uniqueNext.length > 0 || Boolean(newToken)));
        setTotalCatalog(data.totalCatalog ?? totalCatalog);
        if (Array.isArray(data.savedItems)) {
          setSavedItems(data.savedItems);
        }
        setPreferredSize(data.preferredSize ?? preferredSize);
        setMaxBudgetCents(
          data.maxBudgetCents !== undefined ? data.maxBudgetCents : maxBudgetCents
        );
        setEmptyReason(data.emptyReason ?? null);
        setStatusText(
          uniqueNext.length > 0
            ? `LOADED ${uniqueNext.length} MORE`
            : "NO MORE MATCHES"
        );
      } catch {
        setNotice("Network error while searching for more matches.");
        setStatusText("SWIPE TO TEACH IT");
      } finally {
        setLoadingMore(false);
      }
    },
    [
      batchOffset,
      colorsBroadened,
      loadingMore,
      maxBudgetCents,
      nextPageToken,
      preferredSize,
      totalCatalog,
      user,
    ]
  );

  const handleRestartGuest = () => {
    setGuestHistory([]);
    setDeck(initialDeck);
    setSavedCount(0);
    setStatusText("SWIPE TO TEACH IT");
    setNotice(null);
  };

  const runStylistRequest = async (queryText: string, broadenColors = false) => {
    const q = queryText.trim();
    if (!q || stylistLoading) return;

    setStylistLoading(true);
    setStylistError(null);
    setNotice(null);
    setWriteError(null);
    setLookSession(null);

    try {
      const res = await fetch("/api/stylist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: q, broadenColors }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStylistError(
          data.error ||
            "Ask the Stylist failed. Your request is still in the box—retry or keep swiping."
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
      setStylistError(
        "Network error reaching Ask the Stylist. Your request is preserved—retry or continue swiping."
      );
    } finally {
      setStylistLoading(false);
    }
  };

  const handleStylistSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    await runStylistRequest(stylistQuery);
  };

  const clearStylistFilter = async () => {
    setActiveFilters(null);
    setStylistQuery("");
    setStylistError(null);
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

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (document.activeElement as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      if (e.key === "ArrowRight" && activeCard && !pendingPassCard) {
        e.preventDefault();
        commitSwipe("like");
      } else if (e.key === "ArrowLeft" && activeCard && !pendingPassCard) {
        e.preventDefault();
        initiatePass();
      } else if (e.key === "Escape" && pendingPassCard) {
        e.preventDefault();
        setPendingPassCard(null);
      } else if ((e.key === "z" || e.key === "Z" || e.key === "Backspace") && canUndo && !pendingPassCard) {
        e.preventDefault();
        handleUndo();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeCard, canUndo, commitSwipe, handleUndo, initiatePass, pendingPassCard]);

  // iPhone Safari native touch tracking (non-passive touchmove prevents scroll hijack mid-swipe)
  useEffect(() => {
    const el = cardRef.current;
    if (!el) return;

    let touchState: {
      startX: number;
      startY: number;
      dx: number;
      locked: boolean;
    } | null = null;

    const onTouchStart = (e: TouchEvent) => {
      if (isBusy || !activeCard || e.touches.length !== 1) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("a, button")) return;
      const t = e.touches[0];
      touchState = { startX: t.clientX, startY: t.clientY, dx: 0, locked: false };
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!touchState || e.touches.length !== 1) return;
      const t = e.touches[0];
      const dx = t.clientX - touchState.startX;
      const dy = t.clientY - touchState.startY;
      if (!touchState.locked) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        if (Math.abs(dy) > Math.abs(dx)) {
          touchState = null;
          return;
        }
        touchState.locked = true;
      }
      e.preventDefault();
      touchState.dx = dx;
      setDragDx(dx);
    };

    const onTouchEnd = () => {
      if (!touchState) return;
      const { dx, locked } = touchState;
      touchState = null;
      if (!locked) return;
      if (dx >= 76) {
        commitSwipe("like");
      } else if (dx <= -76) {
        initiatePass();
      } else {
        setDragDx(0);
      }
    };

    el.addEventListener("touchstart", onTouchStart, { passive: true });
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    el.addEventListener("touchend", onTouchEnd, { passive: true });
    el.addEventListener("touchcancel", onTouchEnd, { passive: true });

    return () => {
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("touchend", onTouchEnd);
      el.removeEventListener("touchcancel", onTouchEnd);
    };
  }, [activeCard, commitSwipe, initiatePass, isBusy]);

  const onPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType === "touch") return; // handled by non-passive Safari touch listeners above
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
      initiatePass();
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
        activeFilters.colors && activeFilters.colors.length > 0
          ? activeFilters.colors.join(" OR ")
          : activeFilters.color,
        activeFilters.category,
        ...(activeFilters.tags ?? []),
        typeof activeFilters.maxPriceCents === "number"
          ? `under ${formatPrice(activeFilters.maxPriceCents, activeFilters.currency)}`
          : null,
        activeFilters.broadened ? "(broadened colors)" : null,
      ]
        .filter(Boolean)
        .join(" · ")
        .toUpperCase() || activeFilters.rawQuery.toUpperCase()
    : null;

  return (
    <main className="discovery-screen" aria-label="DRESSVO mobile clothing discovery">
      {/* Top Brand & Navigation Bar */}
      <header className="site-bar">
        <Link href={user ? "/discover" : "/"} className="wordmark">
          DRESSVO/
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
                aria-label={`Saved liked items (${savedCount})`}
              >
                ♥ SAVED {savedCount}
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
                      href="/onboarding"
                      className="account-menu-item"
                      role="menuitem"
                      onClick={() => setMenuOpen(false)}
                    >
                      {initialBoardStatus === "analyzed"
                        ? "STYLE PROFILE ✓"
                        : "STYLE PROFILE"}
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
            {lookSession
              ? "(LOOK) SHOP THE REFERENCE"
              : `(01) ${mode === "fixtures" ? "DISCOVERY · FIXTURES" : "DISCOVERY"}`}
          </p>
          <h1 className="headline">
            {lookSession ? "SWIPE TO BUILD THE LOOK." : "SWIPE. IT LEARNS YOUR EYE."}
          </h1>
        </div>
        <span className="index-tag" aria-live="polite">
          ({String(Math.min(swipedIndex, Math.max(displayTotal, 1))).padStart(2, "0")} /{" "}
          {String(displayTotal).padStart(2, "0")})
        </span>
      </div>

      {/* Stylist Request Bar (Shop a Look on hold until Discover is finished) */}
      <form className="stylist-bar" onSubmit={handleStylistSearch} role="search">
        <input
          type="search"
          className="stylist-input"
          aria-label="Ask AI shopping agent"
          placeholder='Ask agent: "wedding guest dress in winter under $50"'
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

      {/* Compact Inline Shop a Look Setup Drawer inside Discover */}
      {lookDrawerOpen && (
        <form
          className="inline-notice"
          style={{ flexDirection: "column", alignItems: "stretch", gap: 8, padding: 10 }}
          onSubmit={startLookSession}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span className="field-label">SHOP A LOOK · UPLOAD PHOTO + BUDGET</span>
            <button
              type="button"
              className="filter-clear-btn"
              onClick={() => setLookDrawerOpen(false)}
            >
              CLOSE
            </button>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 76px", gap: 6 }}>
            <input
              type="file"
              aria-label="Outfit reference photo"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => setLookFile(e.target.files?.[0] ?? null)}
              className="dressvo-input"
              style={{ minWidth: 0, width: "100%", height: 34, padding: "5px 6px", fontSize: 11 }}
            />
            <input
              type="number"
              aria-label="Total look budget in USD"
              min={20}
              max={10000}
              value={lookBudgetInput}
              onChange={(e) => setLookBudgetInput(e.target.value)}
              className="dressvo-input"
              style={{ minWidth: 0, width: "100%", height: 34, fontSize: 12 }}
              placeholder="$300"
            />
          </div>
          <button
            type="submit"
            className="dressvo-btn dressvo-btn--solid"
            style={{ minHeight: 36, fontSize: 10.5 }}
            disabled={lookLoading}
          >
            {lookLoading
              ? "FINDING PIECES..."
              : `SWIPE LOOK UNDER $${lookBudgetInput || "300"} →`}
          </button>
        </form>
      )}

      {/* Compact Running Total Bar when Shop a Look is active */}
      {lookSession && (
        <div className="filter-banner" role="status" style={{ flexDirection: "column", alignItems: "stretch", gap: 4 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <span>
              LOOK TOTAL: {formatPrice(lookTotalCents)} /{" "}
              {formatPrice(lookSession.budgetCents)} · {lookSession.added.length} ADDED
            </span>
            <button
              type="button"
              className="filter-clear-btn"
              onClick={exitLookMode}
            >
              REGULAR SWIPING
            </button>
          </div>
          {lookSession.missing.length > 0 && (
            <span style={{ fontSize: 9.5, color: "var(--dressvo-red-dark)" }}>
              MISSING:{" "}
              {lookSession.missing
                .map((m) => `${m.label.toUpperCase()} (${m.reason})`)
                .join(" · ")}
            </span>
          )}
        </div>
      )}

      {activeFilters && !lookSession && (
        <div
          className="filter-banner"
          role="status"
          style={{
            background: "var(--ink, #12151c)",
            color: "#ffffff",
            padding: "8px 12px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
          }}
        >
          <span style={{ fontWeight: 700, fontSize: 11.5, letterSpacing: "0.03em" }}>
            Mission Mode: {activeFilters.rawQuery || activeFilterSummary}
          </span>
          <button
            type="button"
            className="filter-clear-btn"
            onClick={clearStylistFilter}
            aria-label="Exit Mission Mode and return to general feed"
            style={{
              color: "#ffffff",
              borderColor: "rgba(255,255,255,0.45)",
              fontWeight: 700,
              padding: "2px 8px",
            }}
          >
            ×
          </button>
        </div>
      )}

      {user && !activeFilters && !lookSession && (
        <div className="filter-banner" role="status">
          <span>
            PROFILE:{" "}
            {[
              activeSeason ? activeSeason.toUpperCase() : null,
              preferredSize ? `SIZE ${preferredSize}` : null,
              maxBudgetCents ? `UNDER ${formatPrice(maxBudgetCents)}` : null,
              "US SHIPPING",
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
          <Link href="/onboarding" className="filter-clear-btn">
            EDIT
          </Link>
        </div>
      )}

      {stylistError && (
        <div className="inline-notice inline-notice--error" role="alert">
          <span>{stylistError}</span>
          <div style={{ display: "flex", gap: 8, flexShrink: 0 }}>
            <button
              type="button"
              className="filter-clear-btn"
              onClick={() => runStylistRequest(stylistQuery)}
            >
              RETRY
            </button>
            <button
              type="button"
              className="filter-clear-btn"
              onClick={() => setStylistError(null)}
            >
              DISMISS
            </button>
          </div>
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

      {/* Framed Swipe Window */}
      <section className="swipe-window" aria-label="Clothing card deck">
        <div className="window-bar">
          <span className="window-brand">
            <span className="sq-dot" aria-hidden="true" />{" "}
            {lookSession ? "SHOP A LOOK" : "DRESSVO"}
          </span>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {user && !lookSession && !activeFilters && !reachedDailyCap && (
              <button
                type="button"
                onClick={handleRefreshDeck}
                disabled={refreshingDeck || loadingMore}
                title="Refresh Deck — fetch a brand new batch of 10 items"
                aria-label="Refresh Deck"
                style={{
                  border: "1px solid var(--line, rgba(18,21,28,0.22))",
                  background: "transparent",
                  color: "inherit",
                  fontSize: 10,
                  fontWeight: 700,
                  letterSpacing: "0.05em",
                  padding: "2px 7px",
                  cursor: refreshingDeck ? "wait" : "pointer",
                  fontFamily: "inherit",
                }}
              >
                {refreshingDeck ? "↻ ..." : "↻ REFRESH"}
              </button>
            )}
            <span id="window-status">{statusText}</span>
          </div>
        </div>

        <div className="window-body">
          {activeCard ? (
            <>
              <div className="card-stack-wrap">
                <div
                  className={`stack-lip stack-lip--second ${
                    !lookSession && deck.length < 3 ? "is-hidden" : ""
                  }`}
                  aria-hidden="true"
                />
                <div
                  className={`stack-lip stack-lip--first ${
                    !lookSession && deck.length < 2 ? "is-hidden" : ""
                  }`}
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
                    <ProductImage
                      key={activeCard.id}
                      className="card-image"
                      imageUrl={activeCard.imageUrl}
                      imagePermission={activeCard.imagePermission}
                      brand={activeCard.brand}
                      name={activeCard.name}
                      draggable={false}
                    />
                    {lookSession ? (
                      <span className="demo-pill">
                        {lookSession.slots[lookSession.slotIndex]?.label.toUpperCase()}
                      </span>
                    ) : activeCard.isDemo ? (
                      <span className="demo-pill">FIXTURE</span>
                    ) : (() => {
                      const sizeMatch = preferredSize
                        ? resolveRetailerSizeMatch(activeCard, preferredSize)
                        : null;
                      if (sizeMatch?.matched && sizeMatch.badgeLabel) {
                        return <span className="demo-pill">{sizeMatch.badgeLabel}</span>;
                      }
                      if (activeCard.discoverySource === "live_discovery") {
                        return <span className="demo-pill">LIVE FIND · US</span>;
                      }
                      return null;
                    })()}
                    {activeCard.lookLabel && (
                      <span className="photo-caption">{activeCard.lookLabel}</span>
                    )}
                    <div
                      className="decision-badge decision-badge--like"
                      style={{ opacity: likeOpacity }}
                      aria-hidden="true"
                    >
                      {lookSession ? "+ ADD" : "♥ LIKE"}
                    </div>
                    <div
                      className="decision-badge decision-badge--pass"
                      style={{ opacity: passOpacity }}
                      aria-hidden="true"
                    >
                      {lookSession ? "NEXT →" : "× PASS"}
                    </div>
                  </div>

                  {/* Two-Column Specification Block */}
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
                        onClick={trackRetailerClick}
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

              {/* Three Rectangular Action Buttons */}
              <div className="action-row">
                <button
                  type="button"
                  className="dressvo-btn dressvo-btn--outline"
                  disabled={!canUndo || isBusy}
                  onClick={handleUndo}
                  aria-label="Undo previous swipe"
                >
                  UNDO
                </button>
                <button
                  type="button"
                  className="dressvo-btn dressvo-btn--outline"
                  disabled={isBusy}
                  onClick={initiatePass}
                  aria-label={lookSession ? "Pass and show another option" : "Pass on this clothing piece"}
                >
                  <span aria-hidden="true">×</span> PASS
                </button>
                <button
                  type="button"
                  className="dressvo-btn dressvo-btn--solid"
                  disabled={isBusy}
                  onClick={() => commitSwipe("like")}
                  aria-label={lookSession ? "Add this piece to the look" : "Like this clothing piece"}
                >
                  <span aria-hidden="true">♥</span> LIKE
                </button>
              </div>
            </>
          ) : reachedDailyCap ? (
            <section className="summary-view" aria-label="Daily deck complete">
              <div className="summary-head">
                <p className="section-num">({dailySwipeLimit} / {dailySwipeLimit} DAILY SWIPES)</p>
                <h2 className="summary-heading">ALL CAUGHT UP.</h2>
                <p className="summary-copy">
                  You&apos;re all caught up for today! Come back tomorrow for a fresh deck.
                </p>
                {dailyResetAt && (
                  <p className="field-hint" style={{ marginTop: 6 }}>
                    Resets at {new Date(dailyResetAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
                  </p>
                )}
              </div>
              <div className="summary-controls" style={{ gridTemplateColumns: "1fr" }}>
                <Link href="/saved" className="dressvo-btn dressvo-btn--solid">
                  ♥ VIEW SAVED ({savedCount})
                </Link>
              </div>
            </section>
          ) : lookSession ? (
            /* Shop a Look End Summary inside Discover */
            <section className="summary-view" aria-label="Look summary">
              <div className="summary-head">
                <p className="section-num">
                  (LOOK SUMMARY · {formatPrice(lookTotalCents)} /{" "}
                  {formatPrice(lookSession.budgetCents)})
                </p>
                <h2 className="summary-heading">
                  {lookSession.added.length} PIECE
                  {lookSession.added.length === 1 ? "" : "S"} IN YOUR LOOK.
                </h2>
                <p className="summary-copy">
                  {lookSession.missing.length > 0
                    ? `${lookSession.missing.length} piece(s) could not be matched within budget from the current catalog (live retailer discovery is not wired).`
                    : "All pieces matched within your budget."}
                </p>
              </div>

              <ul className="saved-list">
                {lookSession.added.map((entry) => (
                  <li key={entry.product.id} className="saved-item">
                    <img
                      className="saved-thumb"
                      src={entry.product.imageUrl}
                      alt={entry.product.name}
                    />
                    <div className="saved-meta">
                      <div className="saved-top">
                        <span className="saved-brand">
                          {entry.product.brand} · {entry.label.toUpperCase()}
                        </span>
                        <span className="saved-price">
                          {formatPrice(entry.product.priceCents, entry.product.currency)}
                        </span>
                      </div>
                      <p className="saved-name">{entry.product.name}</p>
                      <a
                        className="retailer-link"
                        href={entry.product.canonicalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <span>
                          {formatRetailerHost(
                            entry.product.canonicalUrl,
                            entry.product.retailer
                          )}
                        </span>
                        <span aria-hidden="true">↗</span>
                      </a>
                    </div>
                  </li>
                ))}
                {lookSession.missing.map((m) => (
                  <li
                    key={m.slot}
                    className="saved-item"
                    style={{ gridTemplateColumns: "1fr" }}
                  >
                    <div className="saved-meta">
                      <span className="saved-brand">
                        MISSING: {m.label.toUpperCase()}
                      </span>
                      <p className="field-hint">{m.reason}</p>
                    </div>
                  </li>
                ))}
              </ul>

              {user && !activeFilters && !feedbackSubmitted && !feedbackSkipped && (
                <form
                  className="optional-links-box"
                  onSubmit={handleSubmitFeedback}
                  aria-label="Quick beta feedback"
                  style={{ marginBottom: 12 }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <span className="section-num">QUICK BETA FEEDBACK (OPTIONAL)</span>
                    <button
                      type="button"
                      className="filter-clear-btn"
                      onClick={() => setFeedbackSkipped(true)}
                    >
                      SKIP
                    </button>
                  </div>

                  {fbError && (
                    <p style={{ fontSize: 11, color: "var(--dressvo-red-dark)", marginTop: 4 }} role="alert">
                      {fbError}
                    </p>
                  )}

                  <div className="field-group" style={{ marginTop: 6 }}>
                    <span className="field-label">Would you have bought any of the items?</span>
                    <div className="tag-list">
                      {(["yes", "maybe", "no"] as const).map((val) => (
                        <button
                          key={val}
                          type="button"
                          className={`tag-chip ${fbWouldBuy === val ? "is-selected" : ""}`}
                          aria-pressed={fbWouldBuy === val}
                          onClick={() => setFbWouldBuy(val)}
                        >
                          {val.toUpperCase()}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="field-group" style={{ marginTop: 6 }}>
                    <span className="field-label">How well did DRESSVO detect your style?</span>
                    <div className="tag-list">
                      {(
                        [
                          { v: "not_well", l: "NOT WELL" },
                          { v: "somewhat_well", l: "SOMEWHAT WELL" },
                          { v: "very_well", l: "VERY WELL" },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.v}
                          type="button"
                          className={`tag-chip ${fbStyleDetection === opt.v ? "is-selected" : ""}`}
                          aria-pressed={fbStyleDetection === opt.v}
                          onClick={() => setFbStyleDetection(opt.v)}
                        >
                          {opt.l}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="field-group" style={{ marginTop: 6 }}>
                    <span className="field-label">Would you tell a friend about DRESSVO?</span>
                    <div className="tag-list">
                      {(["yes", "maybe", "no"] as const).map((val) => (
                        <button
                          key={val}
                          type="button"
                          className={`tag-chip ${fbWouldRecommend === val ? "is-selected" : ""}`}
                          aria-pressed={fbWouldRecommend === val}
                          onClick={() => setFbWouldRecommend(val)}
                        >
                          {val.toUpperCase()}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="field-group" style={{ marginTop: 6 }}>
                    <label className="field-label" htmlFor="beta-feedback-comments">
                      Any comments? (Optional)
                    </label>
                    <textarea
                      id="beta-feedback-comments"
                      className="dressvo-textarea"
                      placeholder="What felt spot-on or off?"
                      value={fbComments}
                      onChange={(e) => setFbComments(e.target.value)}
                    />
                  </div>

                  <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                    <button
                      type="submit"
                      className="dressvo-btn dressvo-btn--solid"
                      disabled={fbSaving}
                      style={{ flex: 1 }}
                    >
                      {fbSaving ? "SENDING..." : "SUBMIT FEEDBACK"}
                    </button>
                    <button
                      type="button"
                      className="dressvo-btn dressvo-btn--outline"
                      onClick={() => setFeedbackSkipped(true)}
                    >
                      SKIP
                    </button>
                  </div>
                </form>
              )}

              {user && !activeFilters && feedbackSubmitted && (
                <div className="inline-notice" role="status" style={{ marginBottom: 10 }}>
                  <span>✓ THANKS FOR YOUR BETA FEEDBACK.</span>
                </div>
              )}

              <div className="summary-controls">
                <button
                  type="button"
                  className="dressvo-btn dressvo-btn--outline"
                  disabled={!canUndo || isBusy}
                  onClick={handleUndo}
                >
                  UNDO
                </button>
                <button
                  type="button"
                  className="dressvo-btn dressvo-btn--solid"
                  onClick={exitLookMode}
                >
                  RETURN TO SWIPING →
                </button>
              </div>
            </section>
          ) : (
            /* Regular Empty / End-of-Deck State */
            <section className="summary-view" aria-label="Deck status">
              <div className="summary-head">
                <p className="section-num">
                  {activeFilters
                    ? "(STYLIST FILTER)"
                    : batchTotal === 0 && user
                      ? "(NO VERIFIED MATCHES)"
                      : "(EDIT COMPLETE)"}
                </p>
                <h2 className="summary-heading">
                  {activeFilters
                    ? "NO CATALOG MATCHES."
                    : user && batchTotal === 0
                      ? "NO VERIFIED MATCHES YET."
                      : user
                        ? `${savedCount} ${savedCount === 1 ? "PIECE" : "PIECES"} SAVED.`
                        : `${guestLiked.length} ${guestLiked.length === 1 ? "PIECE" : "PIECES"} SAVED.`}
                </h2>
                <p className="summary-copy">
                  {activeFilters
                    ? "No active US-shipping pieces matched that exact budget and filter. Clear the filter or broaden colors below."
                    : user && emptyReason
                      ? emptyReason
                      : user
                        ? `Finished this ${batchTotal}-card edit. Review what you saved below or tap Show me more for a fresh verified batch.`
                        : "Create a free account to persist your likes across sessions and personalize rankings."}
                </p>
              </div>

              {user && !activeFilters && savedItems.length > 0 && (
                <ul className="saved-list" aria-label="Saved pieces">
                  {savedItems.slice(0, 6).map((card) => (
                    <li key={card.id} className="saved-item">
                      <ProductImage
                        className="saved-thumb"
                        imageUrl={card.imageUrl}
                        imagePermission={card.imagePermission}
                        brand={card.brand}
                        name={card.name}
                        compact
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

              {!user && !activeFilters && guestLiked.length > 0 && (
                <ul className="saved-list">
                  {guestLiked.map((card) => (
                    <li key={card.id} className="saved-item">
                      <ProductImage
                        className="saved-thumb"
                        imageUrl={card.imageUrl}
                        imagePermission={card.imagePermission}
                        brand={card.brand}
                        name={card.name}
                        compact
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

              {activeFilters && deck.length === 0 ? (
                <div className="summary-empty">
                  TRY A BROADER BUDGET OR CLEAR THE STYLIST FILTER.
                </div>
              ) : null}

              {user && !activeFilters && !feedbackSubmitted && !feedbackSkipped && (
                <form
                  className="optional-links-box"
                  onSubmit={handleSubmitFeedback}
                  aria-label="Quick beta feedback"
                  style={{ marginBottom: 12 }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <span className="section-num">
                      {reviewAutoOpen ? "QUICK BETA REVIEW" : "QUICK BETA FEEDBACK (OPTIONAL)"}
                    </span>
                    <button
                      type="button"
                      className="filter-clear-btn"
                      disabled={fbSkipping}
                      onClick={handleSkipFeedback}
                    >
                      {fbSkipping ? "SKIPPING..." : "SKIP"}
                    </button>
                  </div>

                  {fbError && (
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                        marginTop: 6,
                      }}
                      role="alert"
                    >
                      <p style={{ fontSize: 11, color: "var(--dressvo-red-dark)" }}>
                        {fbError}
                      </p>
                      <button
                        type="button"
                        className="filter-clear-btn"
                        onClick={() => handleSubmitFeedback()}
                      >
                        RETRY
                      </button>
                    </div>
                  )}

                  <div className="field-group" style={{ marginTop: 6 }}>
                    <span className="field-label">Would you have bought any of these items?</span>
                    <div className="tag-list">
                      {(["yes", "maybe", "no"] as const).map((val) => (
                        <button
                          key={val}
                          type="button"
                          className={`tag-chip ${fbWouldBuy === val ? "is-selected" : ""}`}
                          aria-pressed={fbWouldBuy === val}
                          onClick={() => setFbWouldBuy(val)}
                        >
                          {val.toUpperCase()}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="field-group" style={{ marginTop: 6 }}>
                    <span className="field-label">How well did DRESSVO detect your style?</span>
                    <div className="tag-list">
                      {(
                        [
                          { v: "not_well", l: "NOT WELL" },
                          { v: "somewhat_well", l: "SOMEWHAT WELL" },
                          { v: "very_well", l: "VERY WELL" },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.v}
                          type="button"
                          className={`tag-chip ${fbStyleDetection === opt.v ? "is-selected" : ""}`}
                          aria-pressed={fbStyleDetection === opt.v}
                          onClick={() => setFbStyleDetection(opt.v)}
                        >
                          {opt.l}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="field-group" style={{ marginTop: 6 }}>
                    <span className="field-label">Would you tell a friend about DRESSVO?</span>
                    <div className="tag-list">
                      {(["yes", "maybe", "no"] as const).map((val) => (
                        <button
                          key={val}
                          type="button"
                          className={`tag-chip ${fbWouldRecommend === val ? "is-selected" : ""}`}
                          aria-pressed={fbWouldRecommend === val}
                          onClick={() => setFbWouldRecommend(val)}
                        >
                          {val.toUpperCase()}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="field-group" style={{ marginTop: 6 }}>
                    <label className="field-label" htmlFor="beta-feedback-comments">
                      Any comments? (Optional)
                    </label>
                    <textarea
                      id="beta-feedback-comments"
                      className="dressvo-textarea"
                      placeholder="What felt spot-on or off?"
                      value={fbComments}
                      onChange={(e) => setFbComments(e.target.value)}
                    />
                  </div>

                  <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                    <button
                      type="submit"
                      className="dressvo-btn dressvo-btn--solid"
                      disabled={fbSaving}
                      style={{ flex: 1 }}
                    >
                      {fbSaving ? "SENDING..." : "SUBMIT FEEDBACK"}
                    </button>
                    <button
                      type="button"
                      className="dressvo-btn dressvo-btn--outline"
                      disabled={fbSkipping}
                      onClick={handleSkipFeedback}
                    >
                      {fbSkipping ? "SKIPPING..." : "SKIP"}
                    </button>
                  </div>
                </form>
              )}

              {user && !activeFilters && fbThankYou && (
                <div className="inline-notice" role="status" style={{ marginBottom: 10 }}>
                  <span>✓ THANKS FOR YOUR FEEDBACK — OPENING SAVED…</span>
                </div>
              )}

              <div className="summary-controls">
                {activeFilters &&
                !activeFilters.broadened &&
                ((activeFilters.colors && activeFilters.colors.length > 0) ||
                  activeFilters.color ||
                  (activeFilters.tags && activeFilters.tags.length > 0)) ? (
                  <>
                    <button
                      type="button"
                      className="dressvo-btn dressvo-btn--outline"
                      onClick={clearStylistFilter}
                    >
                      CLEAR
                    </button>
                    <button
                      type="button"
                      className="dressvo-btn dressvo-btn--solid"
                      onClick={() => runStylistRequest(stylistQuery, true)}
                    >
                      BROADEN COLORS{typeof activeFilters.maxPriceCents === "number"
                        ? ` (KEEP ${formatPrice(activeFilters.maxPriceCents, activeFilters.currency)})`
                        : ""} →
                    </button>
                  </>
                ) : user && !activeFilters ? (
                  <>
                    {batchTotal === 0 ? (
                      <Link href="/onboarding" className="dressvo-btn dressvo-btn--solid">
                        ADJUST PROFILE →
                      </Link>
                    ) : (
                      <button
                        type="button"
                        className="dressvo-btn dressvo-btn--solid"
                        disabled={loadingMore}
                        onClick={() => handleShowMore(false)}
                      >
                        {loadingMore ? "SEARCHING STORES..." : "SHOW ME MORE →"}
                      </button>
                    )}
                    {preferredColors.length > 0 && !colorsBroadened && (
                      <button
                        type="button"
                        className="dressvo-btn dressvo-btn--outline"
                        disabled={loadingMore}
                        onClick={() => handleShowMore(true)}
                      >
                        BROADEN COLORS
                      </button>
                    )}
                    {canUndo && batchTotal > 0 && (
                      <button
                        type="button"
                        className="dressvo-btn dressvo-btn--outline"
                        disabled={!canUndo || isBusy}
                        onClick={handleUndo}
                      >
                        UNDO
                      </button>
                    )}
                    {savedCount > 0 && (
                      <Link href="/saved" className="dressvo-btn dressvo-btn--outline">
                        SAVED ({savedCount})
                      </Link>
                    )}
                    {batchTotal === 0 && (
                      <button
                        type="button"
                        className="dressvo-btn dressvo-btn--outline"
                        disabled={loadingMore}
                        onClick={() => handleShowMore(false)}
                      >
                        {loadingMore ? "SEARCHING..." : "TRY MORE STORES"}
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      className="dressvo-btn dressvo-btn--outline"
                      disabled={!canUndo || isBusy}
                      onClick={handleUndo}
                    >
                      UNDO
                    </button>
                    {activeFilters ? (
                      <button
                        type="button"
                        className="dressvo-btn dressvo-btn--solid"
                        onClick={clearStylistFilter}
                      >
                        CLEAR FILTER →
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="dressvo-btn dressvo-btn--solid"
                        onClick={handleRestartGuest}
                      >
                        SWIPE AGAIN →
                      </button>
                    )}
                  </>
                )}
              </div>
            </section>
          )}
        </div>
      </section>

      {/* "Why did you pass?" Nuanced Feedback Modal */}
      {pendingPassCard && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pass-reason-heading"
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 80,
            background: "rgba(18, 21, 28, 0.56)",
            display: "grid",
            placeItems: "center",
            padding: 16,
          }}
          onClick={() => setPendingPassCard(null)}
        >
          <div
            style={{
              width: "100%",
              maxWidth: 360,
              background: "#ffffff",
              border: "1.5px solid var(--ink, #12151c)",
              padding: 18,
              display: "grid",
              gap: 10,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <span className="section-num">TEACH DRESSVO</span>
              <button
                type="button"
                className="filter-clear-btn"
                onClick={() => setPendingPassCard(null)}
                aria-label="Cancel pass"
              >
                × CANCEL
              </button>
            </div>
            <h2
              id="pass-reason-heading"
              style={{
                margin: 0,
                fontSize: 17,
                fontWeight: 700,
                letterSpacing: "0.02em",
                color: "var(--ink, #12151c)",
              }}
            >
              Why did you pass?
            </h2>
            <p style={{ margin: 0, fontSize: 12, opacity: 0.7 }}>
              {pendingPassCard.brand} · {pendingPassCard.name} (select all that apply)
            </p>
            <div style={{ display: "grid", gap: 8, marginTop: 4 }}>
              {PASS_REASON_OPTIONS.map((opt) => {
                const checked = selectedPassReasons.includes(opt.value);
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="checkbox"
                    aria-checked={checked}
                    onClick={() => togglePassReason(opt.value)}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 10,
                      padding: "10px 12px",
                      border: checked
                        ? "1.5px solid var(--ink, #12151c)"
                        : "1px solid var(--line, rgba(18,21,28,0.22))",
                      background: checked ? "var(--ink, #12151c)" : "#ffffff",
                      color: checked ? "#ffffff" : "var(--ink, #12151c)",
                      cursor: "pointer",
                      textAlign: "left",
                      fontFamily: "inherit",
                    }}
                  >
                    <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                      <span style={{ fontWeight: 700, fontSize: 13 }}>{opt.label}</span>
                      <span style={{ fontSize: 11, opacity: checked ? 0.85 : 0.65 }}>
                        {opt.hint}
                      </span>
                    </span>
                    <span
                      aria-hidden="true"
                      style={{ fontSize: 15, fontWeight: 700, flexShrink: 0 }}
                    >
                      {checked ? "☑" : "☐"}
                    </span>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              className="dressvo-btn dressvo-btn--solid"
              onClick={submitPassReasons}
              style={{ marginTop: 4 }}
            >
              {selectedPassReasons.length > 0
                ? `PASS (${selectedPassReasons.length} SELECTED) →`
                : "PASS →"}
            </button>
          </div>
        </div>
      )}

      <p
        style={{
          margin: "8px 0 0",
          textAlign: "center",
          fontSize: 10.5,
          opacity: 0.65,
          letterSpacing: "0.01em",
        }}
      >
        DRESSVO may earn a commission when you buy through our links.
      </p>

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
