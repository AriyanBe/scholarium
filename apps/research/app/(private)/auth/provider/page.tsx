"use client";
import { useEffect, useRef, useState } from "react";
import { database } from "../../../../lib/client";
import { oauthCallbackURL, oauthProvider } from "../../../../lib/auth-methods";
export default function Provider() {
  const [message, setMessage] = useState("Opening sign-in…");
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void (async () => {
      const params = new URLSearchParams(location.search),
        provider = oauthProvider(params.get("provider"));
      if (!provider) throw Error("This sign-in provider is unavailable.");
      if (params.get("link") === "1" && provider === "custom:orcid") {
        location.replace("/settings#profile");
        return;
      }
      sessionStorage.removeItem("orcid-link");
      const options = {
        redirectTo: oauthCallbackURL(location.origin),
        scopes: provider === "custom:orcid" ? "openid" : undefined,
      };
      const auth = database().auth;
      // Linking is initiated by an explicit button on Settings, never by a URL parameter.
      const { error } = await auth.signInWithOAuth({ provider, options });
      if (error) throw error;
    })().catch(() =>
      setMessage(
        "Could not open this sign-in provider. Return to sign in and try again.",
      ),
    );
  }, []);
  return (
    <main className="session-loading">
      <p role="status">{message}</p>
      <a href="/auth">Return to sign in</a>
    </main>
  );
}
