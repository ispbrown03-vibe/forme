# FORME — Mobile Discovery Screen (Loop 01 Creative Brief)

## 1. Working Brief & Existing Assets
- **Existing files in `/Users/isabellaperkin/Desktop/FORME`:**
  1. `AI Stylist Hero (2).png` (`1366 × 5264`): Establishes the `FORME/` identity ("DRESSED BY LOGIC."), cool slate-mist ground (`#D4DBE8`), crisp card plate (`#E9ECF4`), signal vermilion (`#DC2E1E`) `1px` architectural hairlines and primary CTAs, deep ink-navy (`#0A1240`) body/specification copy, and section `(04) SWIPE` ("SWIPE. IT LEARNS YOUR EYE.") featuring an illustrative card (`VESPER LANE — INK-BLUE OVERSIZED KNIT`) with `UNDO`, `× PASS`, and `♥ LIKE`.
  2. `FORME image set.pdf` (84.98 MB, 27 pages, 27 embedded 8-bit RGB photographs): Cool blue-hour editorial fashion photographs with natural film halation edges.
- **Objective:** Build a single mobile-first discovery screen (`390 × 844` primary viewport, responsive framing on larger screens) with three mock clothing cards, each displaying **brand**, **name**, **price**, and **retailer link**, with functional **Like** and **Pass** interactions, entirely local for Loop 01 (`forme-loop01-gate-20261209`).
- **Typography & Hierarchy Memory:** Use `Helvetica Neue` or `Geist Sans` (`forme-prompt-preview-type-20261209`), restrained sizing and weights, clear within-group vs. between-group spacing intervals, and zero generic glassmorphism or unmotivated gradients (`anti-moodboard.md`).
- **Assumptions labeled:** Because `AI Stylist Hero (2).png` and `FORME image set.pdf` were placed in `/Users/isabellaperkin/Desktop/FORME` today (2026-12-10) directly depicting the swipe product, this new slate-and-vermilion editorial grid is treated as the active visual system for the swipe flow, superseding yesterday's separate prompt-based dark-UI experiment while preserving the user's `Helvetica Neue` typographic restraint. Brands and retailers are explicitly labeled illustrative (`TRY IT. BRANDS SHOWN ARE ILLUSTRATIVE.`).

## 2. Reference Analysis
- **Workspace System (`AI Stylist Hero (2).png` + `FORME image set.pdf`)**:
  - *Observed mechanism*: `1px` `#DC2E1E` structural rules divide cool `#D4DBE8`/`#E9ECF4` planes into an architectural ledger; film photography provides warmth and tactile fabric roughness.
  - *Transfer*: Frame the mobile card as a physical lookbook plate with a stacked next-card edge beneath it and structured metadata cells below the photograph.
- **`R01` — Lacaton & Vassal (Architectural Monograph)**:
  - *Observed mechanism*: Repeating structural bays provide generous daylight and spatial clarity while allowing real content to dominate without ornamental clutter.
  - *Transfer*: Dedicate the primary vertical bay (~58–62% of mobile viewport) to uncropped 3:4 garment photography so textile grain and silhouette lead, supported by compact, predictable metadata bays.
- **`W02` — Are.na & `E02` — The Gentlewoman**:
  - *Observed mechanism*: Collecting and judgment are framed as quiet intellectual curation rather than gamified spectacle; restrained sans-serif hierarchy keeps subject and action clear.
  - *Transfer*: Replace loud Tinder-style rotated rubber stamps with a calm index header (`01 / 03`), clean directional card release, live saved count, and a curatorial end-of-deck dossier showing liked pieces with direct retailer links.
- **A. Song Studio Diagnosis Principles (`alena-principles.md`)**:
  - *Mechanism*: Separate within-group proximity (`4px` between brand and garment title; `6px` between price and retailer link) from between-group intervals (`14px–16px` structural padding); anchor adjacent pale slate values (`#D4DBE8` / `#E9ECF4`) with high-contrast `#0A1240` ink text while reserving high-saturation `#DC2E1E` for `1px` structure, brand index, and the affirmative `♥ LIKE` button.

## 3. Three Distinct Creative Directions

| Axis | Direction A: Architectural Lookbook Plate | Direction B: Nocturnal Vitrine Ledger | Direction C: Full-Bleed Garment Tag Overlay |
| --- | --- | --- | --- |
| **Central Proposition** | Direct mobile productization of `FORME/`'s `"DRESSED BY LOGIC"` specimen card (`(04) SWIPE`). | Late-night Paris slide-table dark mode (`#0E1015` ground) isolating blue-hour film frames. | Edge-to-edge full-bleed garment photography with a floating boutique hangtag anchored over the hem. |
| **Layout & Visual Mechanism** | Cool slate ground (`#D4DBE8`), `1px` `#DC2E1E` structural card plate (`#EEF1F8`) with physical 2-card depth offset; 3:4 uncropped photo bay above a 2-row specification ledger (`Brand` + `Price` / `Garment Name` + `Retailer ↗`), anchored bottom action bar (`↺`, `× PASS`, `♥ LIKE`). | Borderless dark canvas (`#0E1015`), inset film frame, single-column `Helvetica Neue` regular caption block in warm bone (`#ECEAE4`), muted hairline buttons below. | 100dvh photo canvas with semi-opaque paper dossier card pinned over the lower 28% of the photograph and thumb-edge pass/like paddles. |
| **References** | `AI Stylist Hero (2).png`, `R01`, `W02`, `alena-principles.md` | `C01`, `E02`, 2026-12-09 dark-minimal memory | `E01` (MacGuffin), `F02` (Superfine) |
| **Tradeoff** | Commits to the cool-daylight slate palette of `AI Stylist Hero (2).png` rather than dark mode. | Conflicts with the brand-new `AI Stylist Hero (2).png` system placed in the `FORME` folder today. | Overlays UI across garment silhouettes/hemlines and introduces translucent surface noise. |

## 4. Weighted Selection
- **Direction A (4.85 / 5.0)** — Objective fit `5/5` (30%), Comprehension `5/5` (20%), Originality `4.5/5` (20%), Craft potential `5/5` (15%), Feasibility `5/5` (15%).
- **Direction B (3.75 / 5.0)** — High craft, but diverges from the active workspace brand hero (`AI Stylist Hero (2).png`).
- **Direction C (3.30 / 5.0)** — Occludes tailored garment proportions and weakens typographic legibility against varied photo values.

**Decision:** Execute **Direction A (Architectural Lookbook Plate)** so the mobile discovery screen feels unmistakably cut from the same design system as `AI Stylist Hero (2).png` and `FORME image set.pdf`, while honoring restrained `Helvetica Neue` hierarchy, crisp value contrast, accessible touch targets (`>= 44px`), pointer/keyboard swipe mechanics, and zero external dependencies.

## 5. Inspection & Causal Critique Record

| Pass | Observed Symptom | Hypothesized Mechanism | Targeted Correction | Reinspection Evidence |
| --- | --- | --- | --- | --- |
| Pass 1 → Pass 2 | Bottom footer clipped slightly on ~`812px`-tall desktop side-pane viewports (`796 × 812`); stepped red deck lips sat `5px` above the button row; `$420` and `VESPERLANE.STUDIO ↗` floated at unequal bottom edges inside `.card-meta`. | `min-height`/`max-height` without definite `height` allowed nested intrinsic image height (`1311px`) to push container past `calc(100dvh - 36px)`; `margin-bottom: 14px` left insufficient gap below `-9px` stack offset; `align-items: start` left right column shorter than two-line brand stack. | Set definite `height: 100dvh` (mobile) and `height: min(844px, calc(100dvh - 28px))` (`>=520px`) with `flex: 1 1 0` on `.window-body`/`.photo-frame`; increased `.card-stack-wrap` bottom clearance to `21px` (`12px` clear of second stack lip); switched `.card-meta` to `align-items: stretch` with `justify-content: space-between` columns. | Host-verified `final_step_20.png` (`390 × 844`) and `796 × 812` / `900 × 760` checks confirm zero vertical clipping, `21px` card-to-button separation, and locked `721.0px` bottom edge across `$420` and `VESPERLANE.STUDIO ↗`. |
