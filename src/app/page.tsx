import Link from "next/link";
import HomeSwipePreview from "@/components/HomeSwipePreview";
import RevealOnView from "@/components/RevealOnView";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await getCurrentUser();
  const primaryHref = user ? "/discover" : "/signup";

  return (
    <div className="home-page">
      {/* Top Navigation — single-line at 320px, 390px, and 1280px */}
      <header className="home-header">
        <Link href="/" className="wordmark">
          DRESSVO/
        </Link>
        <nav className="home-nav" aria-label="Homepage navigation">
          {user ? (
            <>
              <Link href="/saved" className="home-nav-link">
                SAVED
              </Link>
              <Link href="/discover" className="home-nav-cta">
                FIND MY STYLE
              </Link>
            </>
          ) : (
            <>
              <Link href="/login" className="home-nav-link">
                SIGN IN
              </Link>
              <Link href="/signup" className="home-nav-cta">
                FIND MY STYLE
              </Link>
            </>
          )}
        </nav>
      </header>

      <main>
        {/* HERO — DRESSED BY LOGIC. */}
        <section className="home-section home-hero" aria-label="DRESSVO hero">
          <div className="hero-media-grid">
            {/* Mobile-only static heading above photos so corner labels & faces are never overlapped */}
            <h1 className="hero-display hero-display--mobile" aria-label="Dressed by logic.">
              <span>DRESSED</span>
              <span>BY LOGIC.</span>
            </h1>

            <RevealOnView immediate className="hero-panel-wrap">
              <figure className="hero-panel hero-panel--left">
                <img
                  src="/assets/hero/hero-01-coat.jpg"
                  alt="Tailored navy stand-collar wool coat in cool gallery light"
                  className="hero-img hero-img--coat"
                />
                <span className="hero-city hero-city--tl">(LON)</span>
                <span className="hero-city hero-city--tr">(LA)</span>
                <figcaption className="hero-look-cap">
                  LOOK 001
                  <br />
                  NAVY / WHITE COLLAR
                </figcaption>
              </figure>
            </RevealOnView>

            <RevealOnView immediate className="hero-panel-wrap">
              <figure className="hero-panel hero-panel--right">
                <img
                  src="/assets/hero/hero-02-portrait.jpg"
                  alt="Editorial portrait in black knit turtleneck with gold hoop"
                  className="hero-img hero-img--portrait"
                />
                <span className="hero-city hero-city--tl">(NYC)</span>
                <span className="hero-city hero-city--tr">(MTL)</span>
                <figcaption className="hero-look-cap">
                  LOOK 002
                  <br />
                  BLACK KNIT / GOLD
                </figcaption>
              </figure>
            </RevealOnView>

            {/* Desktop editorial overlapping display title matching AI Stylist Hero (2).png */}
            <div className="hero-display hero-display--desktop" aria-hidden="true">
              <span className="hero-display-line1">DRESSED</span>
              <span className="hero-display-line2">
                <span>BY</span>
                <span>LOGIC.</span>
              </span>
            </div>
          </div>

          <div className="hero-footer-row">
            <span className="hero-subcaption">(SWIPE TO FIND YOUR STYLE)</span>
            <Link href={primaryHref} className="dressvo-btn dressvo-btn--solid home-primary-cta">
              FIND MY STYLE →
            </Link>
          </div>
        </section>

        {/* (01) INTRODUCTION */}
        <section className="home-section" aria-labelledby="sec-01-title">
          <p className="home-eyebrow">(01) INTRODUCTION</p>
          <h2 id="sec-01-title" className="home-display-h2">
            SWIPE RIGHT ON
            <br />
            YOUR STYLE.
          </h2>
          <div className="sec01-grid">
            <div className="sec01-left">
              <p className="home-body-copy">
                Each card is a piece from an independent label. Swipe right on what you love, left on what you don&apos;t.
              </p>
              <p className="home-body-copy">
                No quiz. No endless scroll. Just a swipe.
              </p>
              <RevealOnView>
                <img
                  src="/assets/hero/hero-03-collar.jpg"
                  alt="Close-up of dark wool coat collar over crisp white shirt"
                  className="home-editorial-img sec01-detail-img"
                />
              </RevealOnView>
            </div>
            <RevealOnView className="sec01-right">
              <img
                src="/assets/hero/hero-04-gallery-back.jpg"
                alt="Woman in tailored dark coat viewing painting in minimal gallery"
                className="home-editorial-img sec01-tall-img"
              />
            </RevealOnView>
          </div>
        </section>

        {/* (02) BOUTIQUE DISCOVERY — landscape photos fit inside frame without losing garments */}
        <section className="home-section" aria-labelledby="sec-02-title">
          <p className="home-eyebrow">(02) BOUTIQUE DISCOVERY</p>
          <h2 id="sec-02-title" className="home-display-h2">
            SWIPE PAST THE MAINSTREAM.
            <br />
            INDEPENDENT LABELS, ONE CARD AT A TIME.
          </h2>
          <RevealOnView>
            <div className="home-strip-4">
              <figure className="strip-item">
                <div className="strip-frame strip-frame--fit">
                  <img
                    src="/assets/hero/hero-05-rack.jpg"
                    alt="Minimal showroom single clothing rail with dark coats"
                    className="strip-img strip-img--contain"
                  />
                </div>
                <figcaption className="strip-cap">SMALL ROOMS / SINGLE RAILS</figcaption>
              </figure>
              <figure className="strip-item">
                <div className="strip-frame">
                  <img
                    src="/assets/hero/hero-06-quiet-label.jpg"
                    alt="Model in floor-length dark wool coat leaning against blue gallery wall"
                    className="strip-img strip-img--top"
                  />
                </div>
                <figcaption className="strip-cap">QUIET LABELS</figcaption>
              </figure>
              <figure className="strip-item">
                <div className="strip-frame">
                  <img
                    src="/assets/hero/hero-07-cropped-jacket.jpg"
                    alt="Cropped boxy dark wool jacket on wooden hanger"
                    className="strip-img strip-img--center"
                  />
                </div>
                <figcaption className="strip-cap">SHARP CUTS</figcaption>
              </figure>
              <figure className="strip-item">
                <div className="strip-frame strip-frame--fit">
                  <img
                    src="/assets/hero/hero-08-knits.jpg"
                    alt="Folded stack of dark brushed wool knits on brushed steel shelf"
                    className="strip-img strip-img--contain"
                  />
                </div>
                <figcaption className="strip-cap">FINE KNIT</figcaption>
              </figure>
            </div>
          </RevealOnView>
        </section>

        {/* (03) PERSONALISATION — full 3:4 portrait framing so head & shoes stay visible */}
        <section className="home-section" aria-labelledby="sec-03-title">
          <p className="home-eyebrow">(03) PERSONALISATION</p>
          <h2 id="sec-03-title" className="home-display-h2">
            THE MORE YOU SWIPE,
            <br />
            THE BETTER DRESSVO KNOWS YOUR TASTE.
          </h2>
          <div className="sec03-grid">
            <ul className="taste-ledger">
              <li className="taste-row">
                <span className="taste-week">WEEK 1</span>
                <span className="taste-text">SWIPED RIGHT ON DARK TAILORING, LEFT ON LOGOS</span>
                <span className="taste-tag">(NOTED)</span>
              </li>
              <li className="taste-row">
                <span className="taste-week">WEEK 3</span>
                <span className="taste-text">SWIPED RIGHT ON BOXY SHOULDERS AND NATURAL FIBRES</span>
                <span className="taste-tag">(NOTED)</span>
              </li>
              <li className="taste-row">
                <span className="taste-week">WEEK 8</span>
                <span className="taste-text">KNOWS YOUR NEXT SWIPE BEFORE YOU DO</span>
                <span className="taste-tag">(LEARNED)</span>
              </li>
            </ul>
            <RevealOnView className="sec03-media">
              <img
                src="/assets/hero/hero-09-seated.jpg"
                alt="Seated portrait in black knit turtleneck and tailored wool trousers"
                className="home-editorial-img sec03-img"
              />
            </RevealOnView>
          </div>
        </section>

        {/* (04) SWIPE — LIVE INTERACTIVE PREVIEW */}
        <section className="home-section" aria-labelledby="sec-04-title">
          <p className="home-eyebrow">(04) SWIPE</p>
          <h2 id="sec-04-title" className="home-display-h2">
            SWIPE. IT LEARNS
            <br />
            YOUR EYE.
          </h2>
          <div className="sec04-grid">
            <RevealOnView>
              <figure className="sec04-left">
                <img
                  src="/assets/hero/hero-10-corridor.jpg"
                  alt="Long dark tailored coat walking through sunlit architectural corridor"
                  className="home-editorial-img sec04-img"
                />
                <figcaption className="sec04-cap">
                  TRY IT. BRANDS SHOWN ARE ILLUSTRATIVE.
                </figcaption>
              </figure>
            </RevealOnView>
            <HomeSwipePreview primaryHref={primaryHref} />
          </div>
        </section>

        {/* (05) CLOSING CTA */}
        <section className="home-section" aria-labelledby="sec-05-title">
          <p className="home-eyebrow">(05)</p>
          <h2 id="sec-05-title" className="home-display-h2">
            FIND YOUR NEXT
            <br />
            OBSESSION.
          </h2>
          <RevealOnView>
            <div className="home-strip-4">
              <div className="strip-frame">
                <img
                  src="/assets/hero/hero-11-boots.jpg"
                  alt="Pointed black leather boots in cool architectural daylight"
                  className="strip-img strip-img--center"
                />
              </div>
              <div className="strip-frame">
                <img
                  src="/assets/hero/hero-12-silk-shirt.jpg"
                  alt="Portrait in slate-blue silk button-down shirt"
                  className="strip-img strip-img--top"
                />
              </div>
              <div className="strip-frame">
                <img
                  src="/assets/hero/hero-13-chair-coat.jpg"
                  alt="Charcoal wool overcoat draped over chrome chair"
                  className="strip-img strip-img--center"
                />
              </div>
              <div className="strip-frame">
                <img
                  src="/assets/hero/hero-14-profile.jpg"
                  alt="Side profile in boxy dark workwear jacket"
                  className="strip-img strip-img--top"
                />
              </div>
            </div>
          </RevealOnView>
          <div className="home-closing-cta">
            <Link href={primaryHref} className="dressvo-btn dressvo-btn--solid home-primary-cta">
              FIND MY STYLE →
            </Link>
          </div>
        </section>
      </main>

      <footer className="home-footer">
        <span className="wordmark">DRESSVO/</span>
        <div className="home-footer-links">
          <Link href="/login" className="home-nav-link">
            SIGN IN
          </Link>
          <Link href="/discover" className="home-nav-link">
            DISCOVER
          </Link>
          <Link href="/saved" className="home-nav-link">
            SAVED
          </Link>
          <Link href="/privacy" className="home-nav-link">
            PRIVACY
          </Link>
        </div>
      </footer>
    </div>
  );
}
