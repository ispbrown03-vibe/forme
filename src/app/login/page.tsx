"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import React, { Suspense, useState } from "react";

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const nextPath = params.get("next") || "/discover";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Sign-in failed.");
        setLoading(false);
        return;
      }
      router.push(nextPath.startsWith("/") ? nextPath : "/discover");
      router.refresh();
    } catch {
      setError("Network error while signing in. Please try again.");
      setLoading(false);
    }
  };

  return (
    <div className="viewport-shell">
      <main className="discovery-screen discovery-screen--scroll" aria-label="Sign in to DRESSVO">
      <header className="site-bar">
        <Link href="/" className="wordmark">
          DRESSVO/
        </Link>
        <Link href="/signup" className="saved-box">
          SIGN UP
        </Link>
      </header>

      <div className="intro-strip">
        <div>
          <p className="section-num">(02) ACCOUNT</p>
          <h1 className="headline">WELCOME BACK.</h1>
        </div>
      </div>

      <section className="swipe-window">
        <div className="window-bar">
          <span className="window-brand">
            <span className="sq-dot" aria-hidden="true" /> LOG IN
          </span>
          <span>SERVER SESSION</span>
        </div>

        <div className="window-body">
          {params.get("next") && (
            <div className="inline-notice" role="status">
              <span>Sign in to open your private DRESSVO page.</span>
            </div>
          )}

          {error && (
            <div className="inline-notice inline-notice--error" role="alert">
              <span>{error}</span>
            </div>
          )}

          <form className="panel-form" onSubmit={handleSubmit}>
            <div className="field-group">
              <label className="field-label" htmlFor="login-email">
                Email
              </label>
              <input
                id="login-email"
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
              <label className="field-label" htmlFor="login-password">
                Password
              </label>
              <input
                id="login-password"
                type="password"
                required
                autoComplete="current-password"
                className="dressvo-input"
                placeholder="Your password"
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
              {loading ? "SIGNING IN..." : "SIGN IN →"}
            </button>
          </form>

          <div style={{ marginTop: "auto", paddingTop: 14, display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
            <Link href="/forgot-password" className="retailer-link">
              FORGOT PASSWORD?
            </Link>
            <Link href="/signup" className="nav-link">
              CREATE ACCOUNT →
            </Link>
          </div>
        </div>
      </section>
    </main>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<main className="discovery-screen" />}>
      <LoginForm />
    </Suspense>
  );
}
