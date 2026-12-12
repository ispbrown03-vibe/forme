import Link from "next/link";
import { redirect } from "next/navigation";
import { isAdminUser } from "@/lib/admin";
import { getCurrentUser } from "@/lib/auth";
import { getAdminBetaMetrics } from "@/lib/store";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login?next=/admin");
  }

  if (!isAdminUser(user)) {
    return (
      <div className="viewport-shell">
        <main className="discovery-screen discovery-screen--scroll" aria-label="Access restricted">
          <header className="site-bar">
            <Link href="/discover" className="wordmark">
              DRESSVO/
            </Link>
            <Link href="/discover" className="saved-box">
              ← DISCOVER
            </Link>
          </header>
          <section className="swipe-window" style={{ marginTop: 24 }}>
            <div className="window-bar">
              <span className="window-brand">
                <span className="sq-dot" aria-hidden="true" /> 403 · RESTRICTED
              </span>
              <span>ADMIN ONLY</span>
            </div>
            <div className="window-body">
              <div className="summary-view">
                <h1 className="headline" style={{ fontSize: 22 }}>
                  ACCESS RESTRICTED.
                </h1>
                <p className="summary-copy">
                  This private beta dashboard is restricted to the DRESSVO administrator account.
                </p>
                <Link href="/discover" className="dressvo-btn dressvo-btn--solid" style={{ marginTop: 14 }}>
                  RETURN TO DISCOVER →
                </Link>
              </div>
            </div>
          </section>
        </main>
      </div>
    );
  }

  const metrics = await getAdminBetaMetrics();

  return (
    <div className="viewport-shell">
      <main className="discovery-screen discovery-screen--scroll" aria-label="DRESSVO Private Beta Admin">
        <header className="site-bar">
          <Link href="/discover" className="wordmark">
            DRESSVO/
          </Link>
          <nav className="site-nav">
            <Link href="/discover" className="saved-box">
              ← DISCOVER
            </Link>
          </nav>
        </header>

        <div className="intro-strip">
          <div>
            <p className="section-num">(ADMIN) PRIVATE BETA METRICS</p>
            <h1 className="headline">BETA ACTIVITY OVERVIEW.</h1>
          </div>
        </div>

        <section className="swipe-window">
          <div className="window-bar">
            <span className="window-brand">
              <span className="sq-dot" aria-hidden="true" /> NEON LIVE · NON-TEST ACCOUNTS ONLY
            </span>
            <span>{metrics.excludedTestAccounts} TEST EXCLUDED</span>
          </div>

          <div className="window-body" style={{ gap: 16 }}>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                gap: 10,
              }}
            >
              <div className="optional-links-box">
                <span className="section-num">TOTAL SIGNUPS</span>
                <p className="headline" style={{ fontSize: 28, margin: "4px 0 0" }}>
                  {metrics.totalSignups}
                </p>
              </div>
              <div className="optional-links-box">
                <span className="section-num">COMPLETED ONBOARDINGS</span>
                <p className="headline" style={{ fontSize: 28, margin: "4px 0 0" }}>
                  {metrics.completedOnboardings}
                </p>
              </div>
              <div className="optional-links-box">
                <span className="section-num">USERS WHO SAVED ≥ 1</span>
                <p className="headline" style={{ fontSize: 28, margin: "4px 0 0" }}>
                  {metrics.usersWithSaves}
                </p>
              </div>
              <div className="optional-links-box">
                <span className="section-num">RETURNING USERS (DIFF DAY)</span>
                <p className="headline" style={{ fontSize: 28, margin: "4px 0 0" }}>
                  {metrics.returningUsers}
                </p>
              </div>
            </div>

            <div className="optional-links-box">
              <span className="section-num">TRACKED EVENTS (BETA ACCOUNTS)</span>
              <p className="field-hint" style={{ marginTop: 4 }}>
                Stores only event name, timestamp, and internal account ID. Photos and Ask the Stylist query text are never logged.
              </p>
              <div className="tag-list" style={{ marginTop: 6 }}>
                {Object.keys(metrics.eventCounts).length === 0 ? (
                  <span className="field-hint">No beta events recorded yet.</span>
                ) : (
                  Object.entries(metrics.eventCounts).map(([evt, cnt]) => (
                    <span key={evt} className="tag-chip is-selected">
                      {evt.toUpperCase()}: {cnt}
                    </span>
                  ))
                )}
              </div>
            </div>

            <div className="optional-links-box">
              <span className="section-num">
                BETA FEEDBACK RESPONSES ({metrics.betaFeedback.length})
              </span>
              {metrics.betaFeedback.length === 0 ? (
                <p className="field-hint" style={{ marginTop: 6 }}>
                  No feedback submitted yet.
                </p>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 8 }}>
                  {metrics.betaFeedback.map((fb) => (
                    <div
                      key={fb.userId}
                      style={{
                        border: "1px solid rgba(10,18,64,0.18)",
                        padding: "8px 10px",
                        fontSize: 11,
                        background: "var(--card-bg)",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontWeight: 700 }}>
                        <span>
                          {fb.userId.slice(0, 14)}…{" "}
                          {fb.isTestAccount ? "(TEST)" : "(BETA)"}
                        </span>
                        <span>{fb.submittedDate}</span>
                      </div>
                      <div style={{ marginTop: 4, display: "flex", flexWrap: "wrap", gap: 8 }}>
                        <span>BUY: <strong>{fb.wouldBuy.toUpperCase()}</strong></span>
                        <span>STYLE: <strong>{fb.styleDetection.replace("_", " ").toUpperCase()}</strong></span>
                        <span>FRIEND: <strong>{fb.wouldRecommend.toUpperCase()}</strong></span>
                      </div>
                      {fb.comments && (
                        <p style={{ marginTop: 5, color: "var(--ink-navy)" }}>
                          “{fb.comments}”
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="optional-links-box">
              <span className="section-num">
                BETA ACCOUNTS ({metrics.recentUsers.length}) · INTERNAL IDS ONLY
              </span>
              {metrics.recentUsers.length === 0 ? (
                <p className="field-hint" style={{ marginTop: 6 }}>
                  No non-test signups yet.
                </p>
              ) : (
                <div style={{ overflowX: "auto", marginTop: 6 }}>
                  <table
                    style={{
                      width: "100%",
                      borderCollapse: "collapse",
                      fontSize: 11,
                      fontFamily: "var(--font-mono, monospace)",
                    }}
                  >
                    <thead>
                      <tr style={{ borderBottom: "1px solid var(--dressvo-red)", textAlign: "left" }}>
                        <th style={{ padding: "6px 4px" }}>ACCOUNT ID</th>
                        <th style={{ padding: "6px 4px" }}>SIGNUP</th>
                        <th style={{ padding: "6px 4px" }}>ONBOARD</th>
                        <th style={{ padding: "6px 4px" }}>SAVED</th>
                        <th style={{ padding: "6px 4px" }}>RETURNED</th>
                      </tr>
                    </thead>
                    <tbody>
                      {metrics.recentUsers.map((u) => (
                        <tr
                          key={u.userId}
                          style={{ borderBottom: "1px solid rgba(10,18,64,0.12)" }}
                        >
                          <td style={{ padding: "6px 4px" }}>{u.userId.slice(0, 14)}…</td>
                          <td style={{ padding: "6px 4px" }}>{u.signupDate}</td>
                          <td style={{ padding: "6px 4px" }}>{u.onboarded ? "YES" : "NO"}</td>
                          <td style={{ padding: "6px 4px" }}>{u.savedCount}</td>
                          <td style={{ padding: "6px 4px" }}>{u.isReturning ? "YES" : "NO"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
