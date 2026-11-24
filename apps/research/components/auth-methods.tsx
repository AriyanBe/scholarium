"use client";
import { useEffect, useState } from "react";
import { database } from "../lib/client";
import { enabledProviders } from "../lib/auth-methods";
export function AuthMethods({ register }: { register: boolean }) {
  const [phone, setPhone] = useState(""),
    [code, setCode] = useState(""),
    [sent, setSent] = useState(false),
    [wait, setWait] = useState(0),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  useEffect(() => {
    if (wait) {
      const timer = setTimeout(() => setWait(wait - 1), 1000);
      return () => clearTimeout(timer);
    }
  }, [wait]);
  return (
    <div className="auth-methods">
      {(["google", "orcid"] as const)
        .filter((k) => enabledProviders[k])
        .map((k) => (
          <a
            key={k}
            className="oauth-button"
            href={"/auth/provider?provider=" + k}
          >
            <img src={"/auth/" + k + ".png"} width={20} height={20} alt="" />
            <span>Continue with {k === "google" ? "Google" : "ORCID"}</span>
          </a>
        ))}
      {(enabledProviders.google || enabledProviders.orcid) && <div className="oauth-separator"><span>or continue with email</span></div>}
      {enabledProviders.phone && (
        <details>
          <summary>Continue with a phone number</summary>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setMessage("");
              try {
                const auth = database().auth;
                if (sent) {
                  const { error } = await auth.verifyOtp({
                    phone,
                    token: code,
                    type: "sms",
                  });
                  if (error) throw error;
                  location.replace("/workspace");
                } else {
                  const { error } = await auth.signInWithOtp({
                    phone,
                    options: { shouldCreateUser: register },
                  });
                  if (error) throw error;
                  setSent(true);
                  setWait(60);
                  setMessage("Enter the code sent by SMS.");
                }
              } catch {
                setMessage(
                  "Unable to complete phone verification. Check the number or code and try again.",
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            <label>
              International phone number
              <input
                type="tel"
                required
                pattern="\+[1-9][0-9]{7,14}"
                autoComplete="tel"
                placeholder="+14155550123"
                value={phone}
                disabled={sent}
                onChange={(e) => setPhone(e.target.value)}
              />
            </label>
            {sent && (
              <label>
                Verification code
                <input
                  required
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6,10}"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                />
              </label>
            )}
            <button disabled={busy || (!sent && wait > 0)}>
              {sent ? "Verify code" : "Send SMS code"}
            </button>
            {sent && (
              <button
                type="button"
                disabled={busy || wait > 0}
                onClick={() => {
                  setSent(false);
                  setCode("");
                }}
              >
                {wait
                  ? "Request another code in " + wait + "s"
                  : "Change number or request another code"}
              </button>
            )}
            <p role="status">{message}</p>
          </form>
        </details>
      )}
    </div>
  );
}
