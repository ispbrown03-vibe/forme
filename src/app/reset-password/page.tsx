"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import React, { Suspense, useState } from "react";

function ResetForm() {
  const params = useSearchParams();
  const token = params.get("token") || "";
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not reset password.");
        setLoading(false);
        return;
      }
      setMessage(data.message);
    } catch {
      setError("Network error while resetting password.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="viewport-shell">
      <main className="discovery-screen discovery-screen--scroll" aria-label="Choose new password">
      <header className="site-bar">
        <Link href="/" className="wordmark">
          DRESSVO/
        </Link>
        <Link href="/login" className="saved-box">
          LOG IN
        </Link>
      </header>

      <div className="intro-strip">
        <div>
          <p className="section-num">(02) RECOVERY</p>
          <h1 className="headline">CHOOSE A NEW PASSWORD.</h1>
        </div>
      </div>

      <section className="swipe-window">
        <div className="window-bar">
          <span className="window-brand">
            <span className="sq-dot" aria-hidden="true" /> UPDATE PASSWORD
          </span>
          <span>SINGLE-USE</span>
        </div>

        <div className="window-body">
          {!token && (
            <div className="inline-notice inline-notice--error" role="alert">
              <span>This recovery link is missing its token. Request a new link below.</span>
            </div>
          )}

          {error && (
            <div className="inline-notice inline-notice--error" role="alert">
              <span>{error}</span>
            </div>
          )}

          {message ? (
            <div className="summary-view">
              <div className="inline-notice" role="status">
                <span>{message}</span>
              </div>
              <Link href="/login" className="dressvo-btn dressvo-btn--solid" style={{ marginTop: 10 }}>
                SIGN IN WITH NEW PASSWORD →
              </Link>
            </div>
          ) : (
            <form className="panel-form" onSubmit={handleSubmit}>
              <div className="field-group">
                <label className="field-label" htmlFor="new-password">
                  New password (8+ characters)
                </label>
                <input
                  id="new-password"
                  type="password"
                  required
                  minLength={8}
                  autoComplete="new-password"
                  className="dressvo-input"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>

              <button
                type="submit"
                className="dressvo-btn dressvo-btn--solid"
                disabled={loading || !token}
              >
                {loading ? "UPDATING..." : "SET NEW PASSWORD →"}
              </button>
            </form>
          )}

          <div style={{ marginTop: "auto", paddingTop: 14 }}>
            <Link href="/forgot-password" className="retailer-link">
              REQUEST A FRESH RECOVERY LINK
            </Link>
          </div>
        </div>
      </section>
    </main>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<main className="discovery-screen" />}>
      <ResetForm />
    </Suspense>
  );
}
