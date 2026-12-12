import Link from "next/link";

export const metadata = {
  title: "Privacy Notice — DRESSVO/ Invite-Only Private Beta",
};

export default function PrivacyPage() {
  return (
    <div className="viewport-shell">
      <main
        className="discovery-screen discovery-screen--scroll"
        aria-label="DRESSVO Privacy Notice"
      >
        <header className="site-bar">
          <Link href="/" className="wordmark">
            DRESSVO/
          </Link>
          <nav className="site-nav">
            <Link href="/discover" className="saved-box">
              DISCOVER
            </Link>
            <Link href="/signup" className="nav-link">
              SIGN UP
            </Link>
          </nav>
        </header>

        <div className="intro-strip">
          <div>
            <p className="section-num">(PRIVACY) INVITE-ONLY FRIENDS BETA</p>
            <h1 className="headline">WHAT DRESSVO COLLECTS &amp; KEEPS.</h1>
          </div>
        </div>

        <section className="swipe-window">
          <div className="window-bar">
            <span className="window-brand">
              <span className="sq-dot" aria-hidden="true" /> PRIVACY NOTICE
            </span>
            <span>LAST UPDATED · DEC 2026</span>
          </div>

          <div className="window-body" style={{ gap: 14 }}>
            <div className="optional-links-box">
              <span className="section-num">01 · ACCOUNT &amp; STYLE PROFILE (STORED IN NEON POSTGRES)</span>
              <p className="field-hint" style={{ marginTop: 4 }}>
                DRESSVO is currently an invite-only private beta. When you create an account, DRESSVO stores your name, email address, and a salted scrypt password hash in our Neon Postgres database, plus an HTTP-only session cookie so you stay signed in. Your optional Style Profile — style direction, favorite brands, size, season preference, max budget per item, optional 7-day delivery preference and ZIP code, style/color/category/silhouette tags, and any optional Pinterest or Instagram reference URLs you enter — is stored to personalize your Discover deck.
              </p>
            </div>

            <div className="optional-links-box">
              <span className="section-num">02 · SWIPES, SAVED ITEMS &amp; BETA FEEDBACK (STORED IN NEON POSTGRES)</span>
              <p className="field-hint" style={{ marginTop: 4 }}>
                Your Like, Pass, Undo, and Remove-from-Saved actions are stored against your account ID in Neon so your Saved list carries across sessions and your swipes shape future recommendations. If you submit the optional end-of-deck beta feedback form, your response (one per account) is stored in Neon for the DRESSVO team to review.
              </p>
            </div>

            <div className="optional-links-box">
              <span className="section-num">03 · PHOTOS &amp; ASK THE STYLIST SENT TO GOOGLE GEMINI</span>
              <p className="field-hint" style={{ marginTop: 4 }}>
                <strong>Uploaded inspiration photos:</strong> If you choose to upload photos during Style Profile setup, those images are sent securely over HTTPS to Google’s Gemini API (configured to <code>gemini-3.5-flash-lite</code>, with <code>gemini-flash-latest</code> fallback) solely to extract style, color, category, and silhouette tags. DRESSVO holds uploaded images in server memory only during that request and zeroes/discards them immediately afterward — photos are never stored in Neon, on disk, or in analytics.
              </p>
              <p className="field-hint" style={{ marginTop: 6 }}>
                <strong>Ask the Stylist prompts:</strong> When you use Ask the Stylist, your search text is sent to Google’s Gemini API (<code>gemini-3.5-flash-lite</code>) to parse structured shopping filters (such as category, colors, and price cap). DRESSVO does not store your Stylist query text in analytics or the database. Requests sent to Google’s Gemini API are subject to Google’s Gemini API Terms of Service for the active API tier.
              </p>
            </div>

            <div className="optional-links-box">
              <span className="section-num">04 · PRIVATE BETA ACTIVITY ANALYTICS</span>
              <p className="field-hint" style={{ marginTop: 4 }}>
                To understand whether the beta is working, DRESSVO records lightweight activity events in Neon Postgres containing only: your internal account ID, the event name (<code>signup</code>, <code>onboarding_completed</code>, <code>swipe_like</code>, <code>swipe_pass</code>, <code>saved_remove</code>, or <code>retailer_click</code>), the calendar date, and timestamp. Uploaded photos and Ask the Stylist query text are never included in analytics.
              </p>
            </div>

            <div className="optional-links-box">
              <span className="section-num">05 · EXTERNAL RETAILERS &amp; LIVE PRODUCT VERIFICATION</span>
              <p className="field-hint" style={{ marginTop: 4 }}>
                DRESSVO queries US-shipping retailer storefronts to verify live pricing, product photos, and size availability. When you click a product link, you leave DRESSVO and visit the retailer’s site directly; DRESSVO does not process payments or receive your order details.
              </p>
            </div>

            <div className="optional-links-box">
              <span className="section-num">06 · YOUR CHOICES, DELETION &amp; CONTACT</span>
              <p className="field-hint" style={{ marginTop: 4 }}>
                Photos, size, season, budget, delivery ZIP, and social links are optional and editable anytime from your Style Profile. You can remove saved items anytime from Saved. To request account or data deletion during the private beta, email{" "}
                <a href="mailto:isabella@ascendinnovation.io" className="retailer-link">
                  isabella@ascendinnovation.io
                </a>
                .
              </p>
            </div>

            <div className="summary-controls" style={{ gridTemplateColumns: "1fr 1fr" }}>
              <Link href="/signup" className="dressvo-btn dressvo-btn--outline">
                ← BACK TO SIGN UP
              </Link>
              <Link href="/discover" className="dressvo-btn dressvo-btn--solid">
                OPEN DISCOVER →
              </Link>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
