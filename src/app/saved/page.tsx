import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { formatPrice, formatRetailerHost } from "@/lib/fixtures";
import { listSavedProducts } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function SavedPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login?next=/saved");
  }

  const items = await listSavedProducts(user.id);

  return (
    <div className="viewport-shell">
      <main className="discovery-screen discovery-screen--scroll" aria-label="Saved pieces">
        <header className="site-bar">
          <Link href="/discover" className="wordmark">
            FORME/
          </Link>
          <nav className="site-nav">
            <Link href="/discover" className="saved-box">
              ← DISCOVER
            </Link>
            <Link href="/onboarding" className="nav-link">
              BOARD
            </Link>
          </nav>
        </header>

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
          <span>{user.email.toUpperCase()}</span>
        </div>

        <div className="window-body">
          {items.length === 0 ? (
            <div className="summary-view">
              <div className="summary-empty">
                YOU HAVE NOT LIKED ANY PIECES YET. SWIPE RIGHT OR TAP ♥ LIKE ON DISCOVER TO SAVE ITEMS HERE.
              </div>
              <Link
                href="/discover"
                className="forme-btn forme-btn--solid"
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
                    <img
                      className="saved-thumb"
                      src={item.imageUrl}
                      alt={`${item.brand} ${item.name}`}
                    />
                    <div className="saved-meta">
                      <div className="saved-top">
                        <span className="saved-brand">{item.brand}</span>
                        <span className="saved-price">
                          {formatPrice(item.priceCents, item.currency)}
                        </span>
                      </div>
                      <p className="saved-name">{item.name}</p>
                      <a
                        className="retailer-link"
                        href={item.canonicalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={`Opens ${item.retailer} in a new tab`}
                      >
                        <span>
                          {formatRetailerHost(item.canonicalUrl, item.retailer)}
                        </span>
                        <span aria-hidden="true">↗</span>
                      </a>
                    </div>
                  </li>
                ))}
              </ul>

              <div className="summary-controls" style={{ gridTemplateColumns: "1fr" }}>
                <Link href="/discover" className="forme-btn forme-btn--solid">
                  ← CONTINUE SWIPING
                </Link>
              </div>
            </div>
          )}
        </div>
      </section>
    </main>
    </div>
  );
}
