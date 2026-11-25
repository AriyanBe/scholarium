"use client";
import { useEffect, useState } from "react";
import { configured, database } from "../../../lib/client";
import Link from "next/link";
import {AuthMethods} from "../../../components/auth-methods";
import { Brand } from "../../../components/brand";
export default function Auth() {
  const [mode, setMode] = useState<"login" | "register" | "reset" | "password">(
      "login",
    ),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [passwordConfirmation, setPasswordConfirmation] = useState(""),
    [message, setMessage] = useState(""),
    [recoveryReady, setRecoveryReady] = useState(false),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!configured) return;
    const params = new URLSearchParams(location.search);
    const requested = params.get("mode");
    const recovering = requested === "password";
    if (
      requested === "register" ||
      requested === "reset" ||
      requested === "password"
    )
      setMode(requested);
    database()
      .auth.getSession()
      .then(({ data }) => {
        if (recovering) {
          setRecoveryReady(Boolean(data.session));
          if (!data.session)
            setMessage(
              "This recovery link did not establish a session. Request a new password-reset email.",
            );
        } else if (data.session) location.replace("/workspace");
      });
  }, []);
  function changeMode(next: "login" | "register" | "reset") {
    setMode(next);
    setPassword("");
    setPasswordConfirmation("");
    setMessage("");
    history.replaceState(
      null,
      "",
      next === "login" ? "/auth" : `/auth?mode=${next}`,
    );
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      if (
        (mode === "register" || mode === "password") &&
        password !== passwordConfirmation
      )
        throw Error("The passwords do not match.");
      const db = database(),
        redirect = location.origin + "/auth/callback";
      if (mode === "login") {
        const { error } = await db.auth.signInWithPassword({ email, password });
        if (error) throw error;
        location.assign("/workspace");
      } else if (mode === "register") {
        const { data, error } = await db.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: redirect },
        });
        if (error) throw error;
        if (data.session) location.assign("/workspace");
        else setMessage("Check your email to confirm your personal account.");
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
        location.assign("/workspace");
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
          href="/"
        >
          <Brand />
        </Link>
        <div>
          <p className="eyebrow">A HOME FOR THE CURIOUS</p>
          <h1>
            Your next question.
            <br />
            <span className="editorial-accent">Your next discovery.</span>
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
            This deployment needs its Supabase URL and publishable key before
            accounts can be used. No demonstration account is enabled.
          </div>
        )}
        {configured && (mode==="login" || mode==="register") && <AuthMethods key={mode} register={mode==="register"}/>}
        <form onSubmit={submit}>
          {mode !== "password" && (
            <label>
              Email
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
          {(mode === "register" || mode === "password") && (
            <label>
              Retype new password
              <input
                type="password"
                autoComplete="new-password"
                minLength={12}
                value={passwordConfirmation}
                onChange={(e) => setPasswordConfirmation(e.target.value)}
                required
                aria-invalid={
                  passwordConfirmation.length > 0 &&
                  password !== passwordConfirmation
                }
              />
              {passwordConfirmation.length > 0 &&
                password !== passwordConfirmation && (
                  <small role="alert">Passwords do not match.</small>
                )}
            </label>
          )}
          <button
            className="primary"
            disabled={
              busy || !configured || (mode === "password" && !recoveryReady)
            }
          >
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
              changeMode(mode === "register" ? "login" : "register");
            }}
          >
            {mode === "register"
              ? "Already have an account? Sign in"
              : "New here? Create an account"}
          </button>
          <button
            onClick={() => {
              changeMode("reset");
            }}
          >
            Forgot password?
          </button>
        </div>
      </section>
    </main>
  );
}
