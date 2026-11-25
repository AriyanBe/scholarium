"use client";
import { useEffect, useRef, useState } from "react";
import { database } from "../../../../lib/client";
import { verifiedOrcid } from "../../../../lib/account-identity";
import { Brand } from "../../../../components/brand";
export default function Callback() {
  const [message, setMessage] = useState("Confirming your account…");
  const [linking, setLinking] = useState(false);
  const exchange = useRef<ReturnType<
    ReturnType<typeof database>["auth"]["exchangeCodeForSession"]
  > | null>(null);
  useEffect(() => {
    let active = true;
    async function finish() {
      try {
        const params = new URLSearchParams(location.search);
        const intent = JSON.parse(sessionStorage.getItem("orcid-link") ?? "null");
        const linking = params.get("link") === "orcid" || !!intent;
        if (active) setLinking(linking);
        const fragment = new URLSearchParams(location.hash.slice(1));
        const providerError = params.get("error") ?? fragment.get("error");
        if (
          providerError ||
          params.has("error_description") ||
          fragment.has("error_description")
        )
          throw Error(
            linking
              ? "ORCID linking could not be completed. The identity may already be linked, or consent was declined."
              : providerError === "access_denied"
                ? "Sign-in was cancelled or access was denied. Return to sign in to try again."
                : "The identity provider could not complete sign-in. Return to sign in to try again.",
          );
        const db = database();
        const code = params.get("code");
        if (linking) {
          // Supabase attaches the identity during provider authorization. Keep the
          // initiating session and read its authoritative identities from Auth.
          if (!intent?.owner || !Number.isFinite(intent.time) || Date.now() - intent.time > 15 * 60_000)
            throw Error("Verification expired. Restart it from your signed-in profile settings.");
          const {data, error} = await db.auth.getUser();
          if (error || data.user?.id !== intent.owner)
            throw Error("The original account session is unavailable. Sign back into that account to verify ORCID.");
          if (!verifiedOrcid(data.user))
            throw Error("ORCID was not linked to this account. Return to Settings and check its identity.");
          if (active) {
            sessionStorage.removeItem("orcid-link");
            location.replace("/settings#profile");
          }
          return;
        }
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
        if (active) {
          sessionStorage.removeItem("orcid-link");
          location.replace(
            recovery
              ? "/auth?mode=password"
              : "/workspace",
          );
        }
      } catch (e) {
        if (active) {
          sessionStorage.removeItem("orcid-link");
          setMessage(e instanceof Error ? e.message : "Authentication failed.");
        }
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
      <a href={linking ? "/settings#profile" : "/auth"}>
        {linking ? "Return to profile settings" : "Return to sign in"}
      </a>
    </main>
  );
}
