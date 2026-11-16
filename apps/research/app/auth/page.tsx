"use client";
import { useEffect, useState } from "react";
import { configured, database } from "../../lib/client";
import Link from "next/link";
export default function Auth() {
  const [mode, setMode] = useState<"login" | "register" | "reset" | "password">(
      "login",
    ),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!configured) return;
    const params = new URLSearchParams(location.search);
    if (params.get("mode") === "password") setMode("password");
    database()
      .auth.getSession()
      .then(({ data }) => {
        if (data.session && params.get("mode") !== "password")
          location.replace("/");
      });
  }, []);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const db = database(),
        redirect = location.origin + "/auth/callback";
      if (mode === "login") {
        const { error } = await db.auth.signInWithPassword({ email, password });
        if (error) throw error;
        location.assign("/");
      } else if (mode === "register") {
        const { error } = await db.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: redirect },
        });
        if (error) throw error;
        setMessage("Check your email to confirm your personal account.");
      } else if (mode === "reset") {
        const { error } = await db.auth.resetPasswordForEmail(email, {
          redirectTo: redirect + "?recovery=1",
        });
        if (error) throw error;
        setMessage("If this account exists, a recovery email is on its way.");
      } else {
        const { error } = await db.auth.updateUser({ password });
        if (error) throw error;
        setMessage("Password updated.");
        location.assign("/");
      }
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Unable to sign in.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main id="main" className="auth-layout">
      <section className="auth-story">
        <Link
          className="brand"
          href={process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"}
        >
          r <span>Researcher</span>
        </Link>
        <div>
          <p className="eyebrow">A HOME FOR THE CURIOUS</p>
          <h1>
            Your next question.
            <br />
            <em>Your next discovery.</em>
          </h1>
          <p>
            Follow the literature. Keep your thoughts.
            <br />
            Make room for the work that matters.
          </p>
        </div>
        <small>Discovery belongs to everyone.</small>
      </section>
      <section className="auth-form">
        <p className="eyebrow">YOUR PERSONAL RESEARCH SPACE</p>
        <h2>
          {mode === "register"
            ? "Begin your research journey."
            : mode === "reset"
              ? "Find your way back."
              : mode === "password"
                ? "Set a new password."
                : "Welcome back."}
        </h2>
        <p className="muted">
          A personal account that stays with you, wherever your research takes
          you.
        </p>
        {!configured && (
          <div role="alert" className="notice">
            This deployment needs its Supabase URL and public anon key before
            accounts can be used. No demonstration account is enabled.
          </div>
        )}
        <form onSubmit={submit}>
          {mode !== "password" && (
            <label>
              Personal email
              <input
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </label>
          )}
          {mode !== "reset" && (
            <label>
              Password
              <input
                type="password"
                autoComplete={
                  mode === "login" ? "current-password" : "new-password"
                }
                minLength={mode === "login" ? 1 : 12}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              {mode !== "login" && <small>At least 12 characters.</small>}
            </label>
          )}
          <button className="primary" disabled={busy || !configured}>
            {busy
              ? "Please wait…"
              : mode === "login"
                ? "Sign in"
                : mode === "register"
                  ? "Create personal account"
                  : mode === "reset"
                    ? "Send recovery email"
                    : "Update password"}
          </button>
        </form>
        <p role="status">{message}</p>
        <div className="auth-switch">
          <button
            onClick={() => {
              setMode(mode === "register" ? "login" : "register");
              setMessage("");
            }}
          >
            {mode === "register"
              ? "Already have an account? Sign in"
              : "New here? Create an account"}
          </button>
          <button
            onClick={() => {
              setMode("reset");
              setMessage("");
            }}
          >
            Forgot password?
          </button>
        </div>
      </section>
    </main>
  );
}
