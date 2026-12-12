"use client";

import Link from "next/link";
import React, { useState } from "react";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [previewResetUrl, setPreviewResetUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setPreviewResetUrl(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not request password recovery.");
        setLoading(false);
        return;
      }
      setMessage(data.message);
      if (data.localPreviewResetUrl) {
        setPreviewResetUrl(data.localPreviewResetUrl);
      }
    } catch {
      setError("Network error while requesting recovery link.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="viewport-shell">
      <main className="discovery-screen discovery-screen--scroll" aria-label="Password recovery">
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
          <h1 className="headline">RESET YOUR PASSWORD.</h1>
        </div>
      </div>

      <section className="swipe-window">
        <div className="window-bar">
          <span className="window-brand">
            <span className="sq-dot" aria-hidden="true" /> PASSWORD RECOVERY
          </span>
          <span>SINGLE-USE LINK</span>
        </div>

        <div className="window-body">
          <p className="summary-copy">
            Enter the email on your DRESSVO account. We will issue a single-use recovery link valid for 30 minutes.
          </p>

          {error && (
            <div className="inline-notice inline-notice--error" role="alert" style={{ marginTop: 10 }}>
              <span>{error}</span>
            </div>
          )}

          {message && (
            <div className="inline-notice" role="status" style={{ marginTop: 10, flexDirection: "column", alignItems: "flex-start" }}>
              <span>{message}</span>
              {previewResetUrl && (
                <Link
                  href={previewResetUrl.replace(/^https?:\/\/[^/]+/, "")}
                  className="retailer-link"
                  style={{ marginTop: 6 }}
                >
                  OPEN LOCAL RECOVERY LINK ↗
                </Link>
              )}
            </div>
          )}

          <form className="panel-form" onSubmit={handleSubmit}>
            <div className="field-group">
              <label className="field-label" htmlFor="forgot-email">
                Account email
              </label>
              <input
                id="forgot-email"
                type="email"
                required
                className="dressvo-input"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <button type="submit" className="dressvo-btn dressvo-btn--solid" disabled={loading}>
              {loading ? "GENERATING LINK..." : "SEND RECOVERY LINK →"}
            </button>
          </form>

          <div style={{ marginTop: "auto", paddingTop: 14 }}>
            <Link href="/login" className="retailer-link">
              ← BACK TO SIGN IN
            </Link>
          </div>
        </div>
      </section>
    </main>
    </div>
  );
}
