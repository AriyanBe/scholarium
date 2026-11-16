"use client";
import { useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
let sessionClient: SupabaseClient | undefined;
import { createClient } from "@supabase/supabase-js";
export default function Account() {
  const [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [status, setStatus] = useState(""),
    [signedIn, setSignedIn] = useState(false),
    [busy, setBusy] = useState(false);
  function client() {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
      key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key)
      throw Error("Account management is not configured for this deployment.");
    sessionClient ??= createClient(url, key, {
      auth: { persistSession: true, detectSessionInUrl: true },
    });
    return sessionClient;
  }
  async function run(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }
  async function api(method: string, path: string, body?: unknown) {
    const { data } = await client().auth.getSession();
    const base = process.env.NEXT_PUBLIC_API_URL;
    if (!base) throw Error("Account service is not configured.");
    const res = await fetch(base + path, {
      method,
      headers: {
        Authorization: `Bearer ${data.session?.access_token ?? ""}`,
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const result = await res.json();
    if (!res.ok) throw Error(result.error);
    return result;
  }
  return (
    <main className="document" id="main">
      <a href="/">← Researcher</a>
      <h1>Your account.</h1>
      <p>
        Sign in to export your data, update your password, or delete your
        Researcher account.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            const { error } = await client().auth.signInWithPassword({
              email,
              password,
            });
            if (error) throw error;
            setSignedIn(true);
            setStatus("Signed in.");
          });
        }}
      >
        <label>
          Email
          <input
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label>
          Password
          <input
            type="password"
            autoComplete="current-password"
            minLength={12}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <button className="button" disabled={busy}>
          Sign in
        </button>
        <button
          className="button"
          disabled={busy}
          type="button"
          onClick={() =>
            void run(async () => {
              const { error } = await client().auth.resetPasswordForEmail(
                email,
                { redirectTo: location.origin + "/account/" },
              );
              if (error) throw error;
              setStatus(
                "If the account exists, a recovery link has been sent.",
              );
            })
          }
        >
          Send recovery email
        </button>
      </form>
      <button
        className="button"
        disabled={busy}
        onClick={() =>
          void run(async () => {
            const newPassword = prompt(
              "Enter your new password (at least 12 characters).",
            );
            if (!newPassword || newPassword.length < 12)
              throw Error("Use at least 12 characters.");
            const { error } = await client().auth.updateUser({
              password: newPassword,
            });
            if (error) throw error;
            setStatus("Password updated.");
          })
        }
      >
        Set password after recovery
      </button>
      {signedIn && (
        <>
          <button
            className="button"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const data = await api("GET", "/v1/account/export");
                const url = URL.createObjectURL(
                  new Blob([JSON.stringify(data, null, 2)], {
                    type: "application/json",
                  }),
                );
                const a = document.createElement("a");
                a.href = url;
                a.download = "researcher-export.json";
                a.click();
                URL.revokeObjectURL(url);
                setStatus("Export downloaded.");
              })
            }
          >
            Export data
          </button>
          <button
            className="button"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                if (
                  prompt(
                    "This permanently deletes your Researcher account. Type DELETE to confirm.",
                  ) !== "DELETE"
                )
                  return;
                await api("DELETE", "/v1/account", { confirmation: "DELETE" });
                await client().auth.signOut();
                setSignedIn(false);
                setStatus("Your account has been deleted.");
              })
            }
          >
            Delete account
          </button>
        </>
      )}
      <p role="status" className="status">
        {status}
      </p>
    </main>
  );
}
