"use client";
import { useEffect, useRef, useState } from "react";
import { database } from "../../../../lib/client";
import { Brand } from "../../../../components/brand";
export default function Callback() {
  const [message, setMessage] = useState("Confirming your account…");
  const exchange = useRef<ReturnType<
    ReturnType<typeof database>["auth"]["exchangeCodeForSession"]
  > | null>(null);
  useEffect(() => {
    let active = true;
    async function finish() {
      try {
        const params = new URLSearchParams(location.search);
        const fragment = new URLSearchParams(location.hash.slice(1));
        const providerError = params.get("error") ?? fragment.get("error");
        if (
          providerError ||
          params.has("error_description") ||
          fragment.has("error_description")
        )
          throw Error(
            providerError === "access_denied"
              ? "Sign-in was cancelled or access was denied. Return to sign in to try again."
              : "The identity provider could not complete sign-in. Return to sign in to try again.",
          );
        const db = database();
        const code = params.get("code");
        if (params.get("oauth") === "1" && !code)
          throw Error("Sign-in did not return an authorization code.");
        const { data, error } = code
          ? await (exchange.current ??= db.auth.exchangeCodeForSession(code))
          : await db.auth.getSession();
        if (error) throw error;
        if (!data.session)
          throw Error(
            "The link expired or could not establish a recovery session. Request a new link.",
          );
        const recovery =
          params.get("recovery") === "1" || fragment.get("type") === "recovery";
        if (active)
          location.replace(recovery ? "/auth?mode=password" : "/workspace");
      } catch (e) {
        if (active)
          setMessage(e instanceof Error ? e.message : "Authentication failed.");
      }
    }
    void finish();
    return () => {
      active = false;
    };
  }, []);
  return (
    <main className="session-loading">
      <Brand />
      <p role="status">{message}</p>
      <a href="/auth">Return to sign in</a>
    </main>
  );
}
