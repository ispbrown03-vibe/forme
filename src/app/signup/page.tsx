"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import React, { useEffect, useState } from "react";

export default function SignupPage() {
  const router = useRouter();
  const [inviteCode, setInviteCode] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const fromUrl = params.get("invite") || params.get("code");
      if (fromUrl) setInviteCode(fromUrl.trim());
    } catch {
      // Ignore
    }
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inviteCode, name, email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not create your account.");
        setLoading(false);
        return;
      }
      router.push("/onboarding");
      router.refresh();
    } catch {
      setError("Network error while creating your account. Please retry.");
      setLoading(false);
    }
  };

  return (
    <div className="viewport-shell">
      <main className="discovery-screen discovery-screen--scroll" aria-label="Create DRESSVO account">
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
          <p className="section-num">(02) ACCOUNT</p>
          <h1 className="headline">START YOUR EDIT.</h1>
        </div>
      </div>

      <section className="swipe-window">
        <div className="window-bar">
          <span className="window-brand">
            <span className="sq-dot" aria-hidden="true" /> SIGN UP · INVITE ONLY
          </span>
          <span>FRIENDS BETA</span>
        </div>

        <div className="window-body">
          <p className="summary-copy">
            DRESSVO is currently an invite-only friends beta. Enter your 4-digit invite code to create an account and teach DRESSVO your eye.
          </p>

          {error && (
            <div className="inline-notice inline-notice--error" role="alert" style={{ marginTop: 10 }}>
              <span>{error}</span>
            </div>
          )}

          <form className="panel-form" onSubmit={handleSubmit}>
            <div className="field-group">
              <label className="field-label" htmlFor="signup-invite">
                4-Digit Invite Code
              </label>
              <input
                id="signup-invite"
                type="text"
                inputMode="numeric"
                pattern="[0-9]{4}"
                maxLength={4}
                required
                autoComplete="one-time-code"
                className="dressvo-input"
                placeholder="e.g. 4829"
                value={inviteCode}
                onChange={(e) =>
                  setInviteCode(e.target.value.replace(/\D/g, "").slice(0, 4))
                }
              />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="signup-name">
                Name
              </label>
              <input
                id="signup-name"
                type="text"
                required
                autoComplete="name"
                className="dressvo-input"
                placeholder="Isabella"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="signup-email">
                Email
              </label>
              <input
                id="signup-email"
                type="email"
                required
                autoComplete="email"
                className="dressvo-input"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="signup-password">
                Password (8+ characters)
              </label>
              <input
                id="signup-password"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                className="dressvo-input"
                placeholder="At least 8 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            <button
              type="submit"
              className="dressvo-btn dressvo-btn--solid"
              disabled={loading}
              style={{ marginTop: 4 }}
            >
              {loading ? "CREATING ACCOUNT..." : "CREATE ACCOUNT →"}
            </button>

            <p className="field-hint" style={{ marginTop: 6 }}>
              By creating an account, you acknowledge DRESSVO’s{" "}
              <Link href="/privacy" className="retailer-link">
                Privacy Notice
              </Link>{" "}
              (how your style profile, optional photos, and beta activity are handled).
            </p>
          </form>

          <div style={{ marginTop: "auto", paddingTop: 14, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <Link href="/login" className="retailer-link">
              SIGN IN INSTEAD
            </Link>
            <Link href="/discover" className="nav-link">
              PREVIEW →
            </Link>
          </div>
        </div>
      </section>
    </main>
    </div>
  );
}
