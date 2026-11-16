"use client";
import { useEffect, useState } from "react";
import { database } from "../../../lib/client";
export default function Callback() {
  const [message, setMessage] = useState("Confirming your account…");
  useEffect(() => {
    let active = true;
    async function finish() {
      try {
        const params = new URLSearchParams(location.search);
        if (params.get("error_description"))
          throw Error(params.get("error_description")!);
        const { data, error } = await database().auth.getSession();
        if (error) throw error;
        if (!data.session)
          throw Error(
            "The link expired or was opened in a different browser. Request a new link in this browser.",
          );
        if (active)
          location.replace(
            params.get("recovery") === "1" ? "/auth?mode=password" : "/",
          );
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
      <h1>Researcher</h1>
      <p role="status">{message}</p>
      <a href="/auth">Return to sign in</a>
    </main>
  );
}
