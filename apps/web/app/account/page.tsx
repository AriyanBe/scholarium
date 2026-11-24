"use client";
import { accountUsername } from "../../../../packages/shared-types/src/onboarding";
import { InformationPage } from "../../../../packages/design/information";

import { useEffect, useState } from "react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

type View = "signin" | "recovery" | "password" | "manage";
let sessionClient: SupabaseClient | undefined;

export default function Account() {
  const [view, setView] = useState<View>("signin"),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [confirmation, setConfirmation] = useState(""),
    [status, setStatus] = useState(""),
    [busy, setBusy] = useState(false);

  function client() {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
      key =
        process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key)
      throw Error("Account management is not configured for this deployment.");
    return (sessionClient ??= createClient(url, key, {
      auth: {
        flowType: "implicit",
        persistSession: true,
        detectSessionInUrl: true,
      },
    }));
  }

  useEffect(() => {
    try {
      const db = client();
      const recovery = new URLSearchParams(location.hash.slice(1)).get("type");
      db.auth.getSession().then(({ data }) => {
        if (recovery === "recovery") setView("password");
        else if (data.session) setView("manage");
      });
      const { data } = db.auth.onAuthStateChange((event, session) => {
        if (event === "PASSWORD_RECOVERY") setView("password");
        else if (session)
          setView((current) => (current === "signin" ? "manage" : current));
      });
      return () => data.subscription.unsubscribe();
    } catch {
      return;
    }
  }, []);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setStatus("");
    try {
      await action();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function api(method: string, path: string, body?: unknown) {
    const { data } = await client().auth.getSession();
    const base = process.env.NEXT_PUBLIC_API_URL;
    if (!base) throw Error("Account service is not configured.");
    const response = await fetch(base + path, {
      method,
      headers: {
        Authorization: `Bearer ${data.session?.access_token ?? ""}`,
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const result = await response.json();
    if (!response.ok) throw Error(result.error);
    return result;
  }

  function changeView(next: View) {
    setView(next);
    setPassword("");
    setConfirmation("");
    setStatus("");
  }

  return (
    <InformationPage page="account" workspace={process.env.NEXT_PUBLIC_APP_URL || "/"}>
      <section className="account-card" aria-labelledby="account-title">
        <h2 id="account-title">
          {view === "signin"
            ? "Welcome back."
            : view === "recovery"
              ? "Recover your account."
              : view === "password"
                ? "Choose a new password."
                : "Your account."}
        </h2>

        {view === "signin" && (
          <form
            className="account-form"
            onSubmit={(event) => {
              event.preventDefault();
              void run(async () => {
                const { error } = await client().auth.signInWithPassword({
                  email,
                  password,
                });
                if (error) throw error;
                setView("manage");
                setStatus("Signed in.");
              });
            }}
          >
            <p>Sign in to export data or manage your Scholarium account.</p>
            <AccountInput
              label="Email"
              type="email"
              value={email}
              setValue={setEmail}
              autoComplete="username"
            />
            <AccountInput
              label="Password"
              type="password"
              value={password}
              setValue={setPassword}
              autoComplete="current-password"
            />
            <button className="account-primary" disabled={busy}>
              Sign in
            </button>
            <button type="button" onClick={() => changeView("recovery")}>
              Forgot your password?
            </button>
          </form>
        )}

        {view === "recovery" && (
          <form
            className="account-form"
            onSubmit={(event) => {
              event.preventDefault();
              void run(async () => {
                const { error } = await client().auth.resetPasswordForEmail(
                  email,
                  { redirectTo: location.origin + "/account/" },
                );
                if (error) throw error;
                setStatus(
                  "If the account exists, a recovery link is on its way.",
                );
              });
            }}
          >
            <p>We will send a private recovery link to your account email.</p>
            <AccountInput
              label="Email"
              type="email"
              value={email}
              setValue={setEmail}
              autoComplete="email"
            />
            <button className="account-primary" disabled={busy}>
              Send recovery email
            </button>
            <button type="button" onClick={() => changeView("signin")}>
              Return to sign in
            </button>
          </form>
        )}

        {view === "password" && (
          <form
            className="account-form"
            onSubmit={(event) => {
              event.preventDefault();
              void run(async () => {
                if (password !== confirmation)
                  throw Error("The passwords do not match.");
                const { data } = await client().auth.getSession();
                if (!data.session)
                  throw Error("This recovery link is invalid or expired.");
                const { error } = await client().auth.updateUser({ password });
                if (error) throw error;
                setView("manage");
                setStatus("Password updated.");
              });
            }}
          >
            <p>Use at least 12 characters and enter the password twice.</p>
            <AccountInput
              label="New password"
              type="password"
              value={password}
              setValue={setPassword}
              autoComplete="new-password"
              minLength={12}
            />
            <AccountInput
              label="Retype new password"
              type="password"
              value={confirmation}
              setValue={setConfirmation}
              autoComplete="new-password"
              minLength={12}
              invalid={confirmation.length > 0 && password !== confirmation}
            />
            <button className="account-primary" disabled={busy}>
              Update password
            </button>
          </form>
        )}

        {view === "manage" && (
          <div className="account-form">
            <p>
              Export a copy of your private Scholarium data or permanently close
              your account.
            </p>
            <button
              className="account-primary"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  const data = await api("GET", "/v1/account/export");
                  const url = URL.createObjectURL(
                    new Blob([JSON.stringify(data, null, 2)], {
                      type: "application/json",
                    }),
                  );
                  const anchor = document.createElement("a");
                  anchor.href = url;
                  anchor.download = "scholarium-export.json";
                  anchor.click();
                  URL.revokeObjectURL(url);
                  setStatus("Export downloaded.");
                })
              }
            >
              Export my data
            </button>
            <button
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await client().auth.signOut();
                  changeView("signin");
                })
              }
            >
              Sign out
            </button>
            <div className="account-danger">
              <h2>Close account</h2>
              <p>This permanently removes your account and private records.</p>
              <button
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    if (
                      prompt(
                        "This permanently deletes your Scholarium account. Type DELETE to confirm.",
                      ) !== "DELETE"
                    )
                      return;
                    const { data } = await client().auth.getUser();
                    if (!data.user) throw Error("Sign in again to continue.");
                    const profile = await client().from("profiles").select("*").eq("id",data.user.id).single();
                    if(profile.error) throw Error("Could not verify your username.");
                    const username = profile.data.username || accountUsername(data.user.id);
                    if (window.prompt("Type your username to confirm: " + username) !== username) return;
                    await api("DELETE", "/v1/account", {
                      confirmation: "DELETE", username,
                    });
                    await client().auth.signOut();
                    changeView("signin");
                    setStatus("Your account has been deleted.");
                  })
                }
              >
                Delete account
              </button>
            </div>
          </div>
        )}
        <p role="status" className="account-status">
          {status}
        </p>
      </section>
    </InformationPage>
  );
}

function AccountInput({
  label,
  type,
  value,
  setValue,
  autoComplete,
  minLength,
  invalid,
}: {
  label: string;
  type: string;
  value: string;
  setValue: (value: string) => void;
  autoComplete: string;
  minLength?: number;
  invalid?: boolean;
}) {
  return (
    <label>
      {label}
      <input
        type={type}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        autoComplete={autoComplete}
        minLength={minLength}
        aria-invalid={invalid}
        required
      />
    </label>
  );
}
