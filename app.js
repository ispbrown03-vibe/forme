(() => {
  const CARDS = [
    {
      id: "vesper-lane-knit",
      look: "LOOK 001 / ANTWERP",
      brand: "VESPER LANE",
      brandHtml: "VESPER<br />LANE",
      name: "INK-BLUE OVERSIZED KNIT",
      price: "$420",
      retailerName: "VESPERLANE.STUDIO",
      retailerUrl: "./retailer.html?id=vesper-lane-knit",
      image: "./assets/card-01-vesper-lane.jpg",
      alt: "Editorial portrait in Vesper Lane ink-blue oversized brushed mohair knit sweater",
    },
    {
      id: "atelier-sorel-coat",
      look: "LOOK 002 / PARIS",
      brand: "ATELIER SOREL",
      brandHtml: "ATELIER<br />SOREL",
      name: "MIDNIGHT STAND-COLLAR COAT",
      price: "$890",
      retailerName: "GARMENTORY.COM",
      retailerUrl: "./retailer.html?id=atelier-sorel-coat",
      image: "./assets/card-02-atelier-sorel.jpg",
      alt: "Model wearing Atelier Sorel tailored midnight navy stand-collar wool coat",
    },
    {
      id: "maison-kehl-jacket",
      look: "LOOK 003 / BERLIN",
      brand: "MAISON KEHL",
      brandHtml: "MAISON<br />KEHL",
      name: "CROPPED BOUCLÉ BOXY JACKET",
      price: "$640",
      retailerName: "DOVERSTREETMARKET.COM",
      retailerUrl: "./retailer.html?id=maison-kehl-jacket",
      image: "./assets/card-03-maison-kehl.jpg",
      alt: "Maison Kehl charcoal cropped boxy wool bouclé jacket on wooden hanger",
    },
  ];

  let currentIndex = 0;
  let history = []; // { index, action: 'like' | 'pass', card }
  let isAnimating = false;

  const stackWrapEl = document.getElementById("card-stack-wrap");
  const activeCardEl = document.getElementById("active-card");
  const stackSecondEl = document.getElementById("stack-second");
  const stackThirdEl = document.getElementById("stack-third");
  const cardImageEl = document.getElementById("card-image");
  const cardLookEl = document.getElementById("card-look");
  const cardBrandEl = document.getElementById("card-brand");
  const cardPriceEl = document.getElementById("card-price");
  const cardNameEl = document.getElementById("card-name");
  const cardRetailerEl = document.getElementById("card-retailer");
  const cardRetailerLabelEl = document.getElementById("card-retailer-label");

  const stampLikeEl = document.getElementById("stamp-like");
  const stampPassEl = document.getElementById("stamp-pass");

  const deckCounterEl = document.getElementById("deck-counter");
  const likedCounterEl = document.getElementById("liked-counter");
  const windowStatusEl = document.getElementById("window-status");

  const controlBarEl = document.getElementById("control-bar");
  const undoBtn = document.getElementById("undo-btn");
  const passBtn = document.getElementById("pass-btn");
  const likeBtn = document.getElementById("like-btn");

  const summaryPlateEl = document.getElementById("summary-plate");
  const summaryTitleEl = document.getElementById("summary-title");
  const summarySubtitleEl = document.getElementById("summary-subtitle");
  const savedListEl = document.getElementById("saved-list");
  const summaryEmptyEl = document.getElementById("summary-empty");
  const summaryUndoBtn = document.getElementById("summary-undo-btn");
  const restartBtn = document.getElementById("restart-btn");

  const prefersReducedMotion = () =>
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  CARDS.forEach((item) => {
    const img = new Image();
    img.src = item.image;
  });

  function getLikedCards() {
    return history.filter((entry) => entry.action === "like").map((e) => e.card);
  }

  function updateHeader() {
    const likedCount = getLikedCards().length;
    likedCounterEl.textContent = `LIKED ${likedCount}`;
    likedCounterEl.classList.toggle("has-likes", likedCount > 0);

    if (currentIndex < CARDS.length) {
      deckCounterEl.textContent = `(0${currentIndex + 1} / 0${CARDS.length})`;
      if (history.length === 0) {
        windowStatusEl.textContent = "SWIPE TO TEACH IT";
      } else {
        const last = history[history.length - 1];
        windowStatusEl.textContent =
          last.action === "like" ? "NOTED: LIKED →" : "NOTED: PASSED ←";
      }
    } else {
      deckCounterEl.textContent = `(0${CARDS.length} / 0${CARDS.length})`;
      windowStatusEl.textContent = "(LEARNED)";
    }

    undoBtn.disabled = history.length === 0 || isAnimating;
  }

  function updateStackLips() {
    const remainingAfterCurrent = CARDS.length - 1 - currentIndex;
    stackSecondEl.classList.toggle("is-hidden", remainingAfterCurrent < 1);
    stackThirdEl.classList.toggle("is-hidden", remainingAfterCurrent < 2);
  }

  function resetCardTransform() {
    activeCardEl.style.transform = "";
    activeCardEl.style.opacity = "";
    stampLikeEl.style.opacity = "0";
    stampPassEl.style.opacity = "0";
    activeCardEl.classList.remove(
      "is-dragging",
      "is-exiting-like",
      "is-exiting-pass"
    );
  }

  function renderSummary() {
    const liked = getLikedCards();
    savedListEl.innerHTML = "";

    if (liked.length === 0) {
      summaryTitleEl.textContent = "0 PIECES SAVED.";
      summarySubtitleEl.textContent =
        "You passed on all three independent labels in this set.";
      summaryEmptyEl.hidden = false;
    } else {
      summaryTitleEl.textContent =
        liked.length === 1
          ? "1 PIECE SAVED."
          : `${liked.length} PIECES SAVED.`;
      summarySubtitleEl.textContent =
        "Your liked garments and direct retailer links are held locally below.";
      summaryEmptyEl.hidden = true;

      liked.forEach((card) => {
        const li = document.createElement("li");
        li.className = "saved-item";
        li.innerHTML = `
          <img class="saved-thumb" src="${card.image}" alt="${card.alt}" />
          <div class="saved-meta">
            <div class="saved-top">
              <span class="saved-brand">${card.brand}</span>
              <span class="saved-price">${card.price}</span>
            </div>
            <p class="saved-name">${card.name}</p>
            <a class="retailer-link" href="${card.retailerUrl}" target="_blank" rel="noopener">
              <span>${card.retailerName}</span>
              <span class="arrow-glyph" aria-hidden="true">↗</span>
            </a>
          </div>
        `;
        savedListEl.appendChild(li);
      });
    }
  }

  function render({ animateEnter = false } = {}) {
    updateHeader();

    if (currentIndex >= CARDS.length) {
      stackWrapEl.hidden = true;
      controlBarEl.hidden = true;
      summaryPlateEl.hidden = false;
      renderSummary();
      return;
    }

    summaryPlateEl.hidden = true;
    stackWrapEl.hidden = false;
    controlBarEl.hidden = false;
    resetCardTransform();
    updateStackLips();

    const card = CARDS[currentIndex];
    cardImageEl.src = card.image;
    cardImageEl.alt = card.alt;
    cardLookEl.textContent = card.look;
    cardBrandEl.innerHTML = card.brandHtml;
    cardPriceEl.textContent = card.price;
    cardNameEl.textContent = card.name;
    cardRetailerEl.href = card.retailerUrl;
    cardRetailerLabelEl.textContent = card.retailerName;

    if (animateEnter && !prefersReducedMotion()) {
      activeCardEl.classList.remove("is-entering");
      void activeCardEl.offsetWidth;
      activeCardEl.classList.add("is-entering");
    }
  }

  function commitDecision(action) {
    if (isAnimating || currentIndex >= CARDS.length) return;
    isAnimating = true;
    undoBtn.disabled = true;

    const card = CARDS[currentIndex];
    history.push({ index: currentIndex, action, card });

    if (action === "like") {
      stampLikeEl.style.opacity = "1";
      stampPassEl.style.opacity = "0";
    } else {
      stampPassEl.style.opacity = "1";
      stampLikeEl.style.opacity = "0";
    }

    if (prefersReducedMotion()) {
      currentIndex += 1;
      isAnimating = false;
      render({ animateEnter: false });
      return;
    }

    activeCardEl.style.transform = "";
    activeCardEl.classList.add(
      action === "like" ? "is-exiting-like" : "is-exiting-pass"
    );

    window.setTimeout(() => {
      currentIndex += 1;
      isAnimating = false;
      render({ animateEnter: true });
    }, 210);
  }

  function undoLast() {
    if (isAnimating || history.length === 0) return;
    const last = history.pop();
    currentIndex = last.index;
    render({ animateEnter: true });
  }

  function restartDeck() {
    if (isAnimating) return;
    history = [];
    currentIndex = 0;
    render({ animateEnter: true });
  }

  likeBtn.addEventListener("click", () => commitDecision("like"));
  passBtn.addEventListener("click", () => commitDecision("pass"));
  undoBtn.addEventListener("click", undoLast);
  summaryUndoBtn.addEventListener("click", undoLast);
  restartBtn.addEventListener("click", restartDeck);

  cardRetailerEl.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
  });

  // Pointer Drag Swipe Gesture
  let dragState = null;
  const SWIPE_THRESHOLD = 82;

  activeCardEl.addEventListener("pointerdown", (e) => {
    if (isAnimating || currentIndex >= CARDS.length) return;
    if (e.target.closest("a, button")) return;
    if (e.button !== undefined && e.button !== 0) return;

    dragState = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      dx: 0,
      lockedHorizontal: false,
    };
    activeCardEl.setPointerCapture(e.pointerId);
  });

  activeCardEl.addEventListener("pointermove", (e) => {
    if (!dragState || e.pointerId !== dragState.pointerId) return;

    const dx = e.clientX - dragState.startX;
    const dy = e.clientY - dragState.startY;

    if (!dragState.lockedHorizontal) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      if (Math.abs(dy) > Math.abs(dx)) {
        activeCardEl.releasePointerCapture(e.pointerId);
        dragState = null;
        return;
      }
      dragState.lockedHorizontal = true;
      activeCardEl.classList.add("is-dragging");
    }

    dragState.dx = dx;
    const rotation = Math.max(-5, Math.min(5, dx * 0.03));
    activeCardEl.style.transform = `translate3d(${dx}px, ${Math.abs(dx) * -0.04}px, 0) rotate(${rotation}deg)`;

    const progress = Math.min(1, Math.abs(dx) / SWIPE_THRESHOLD);
    if (dx > 12) {
      stampLikeEl.style.opacity = String(progress);
      stampPassEl.style.opacity = "0";
    } else if (dx < -12) {
      stampPassEl.style.opacity = String(progress);
      stampLikeEl.style.opacity = "0";
    } else {
      stampLikeEl.style.opacity = "0";
      stampPassEl.style.opacity = "0";
    }
  });

  function endDrag(e) {
    if (!dragState || e.pointerId !== dragState.pointerId) return;
    const { dx, lockedHorizontal } = dragState;
    dragState = null;
    activeCardEl.classList.remove("is-dragging");

    if (!lockedHorizontal) return;

    if (dx >= SWIPE_THRESHOLD) {
      commitDecision("like");
    } else if (dx <= -SWIPE_THRESHOLD) {
      commitDecision("pass");
    } else {
      resetCardTransform();
    }
  }

  activeCardEl.addEventListener("pointerup", endDrag);
  activeCardEl.addEventListener("pointercancel", endDrag);

  window.addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = document.activeElement?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") return;

    if (e.key === "ArrowRight" && currentIndex < CARDS.length) {
      e.preventDefault();
      commitDecision("like");
    } else if (e.key === "ArrowLeft" && currentIndex < CARDS.length) {
      e.preventDefault();
      commitDecision("pass");
    } else if (
      (e.key === "z" || e.key === "Z" || e.key === "Backspace") &&
      history.length > 0
    ) {
      e.preventDefault();
      undoLast();
    }
  });

  render();
})();
