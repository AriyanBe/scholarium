"use client";
import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { api, database } from "../lib/client";
import { enabledProviders } from "../lib/auth-methods";
import {
  canDisconnectOrcid,
  usernameControls,
  verifiedOrcid,
  normalizeOrcid,
} from "../lib/account-identity";

export function UsernameEditor({
  current,
  onSaved,
}: {
  current: string;
  onSaved: (name: string) => void;
}) {
  const [draft, setDraft] = useState("");
  const [available, setAvailable] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const controls = usernameControls(current, draft, available, busy);
  async function submit(save: boolean) {
    if (!(save ? controls.save : controls.check)) return;
    const name = draft.trim();
    setBusy(true);
    setMessage("");
    try {
      const options = {
        method: "POST",
        signal: AbortSignal.timeout(15000),
        body: JSON.stringify({ username: name }),
      };
      if (save) {
        const result = await api<{ username: string }>(
          "/v1/account/username",
          options,
        );
        onSaved(result.username);
        setDraft(result.username);
        setAvailable(null);
        setMessage("Username updated.");
      } else {
        const result = await api<{ available: boolean }>(
          "/v1/account/username/check",
          options,
        );
        setAvailable(result.available ? name : null);
        setMessage(
          result.available
            ? "That username is available."
            : "That username is already taken.",
        );
      }
    } catch (error) {
      setAvailable(null);
      setMessage(
        error instanceof Error && error.name === "TimeoutError"
          ? "The request timed out. Check availability again."
          : error instanceof Error
            ? error.message
            : "Username request failed. Please retry.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      className="form-section"
      onSubmit={(e) => {
        e.preventDefault();
        void submit(true);
      }}
    >
      <label>
        Change username
        <input
          placeholder={current}
          required
          maxLength={30}
          disabled={busy}
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            setAvailable(null);
            setMessage("");
          }}
        />
      </label>
      <div className="button-row">
        <button
          type="button"
          disabled={!controls.check}
          onClick={() => void submit(false)}
        >
          Check availability
        </button>
        <button disabled={!controls.save}>Save username</button>
      </div>
      <p role="status">{message}</p>
    </form>
  );
}

export function OrcidSettings({
  owner,
  manual,
  onManual,
  onVerified,
}: {
  owner: string;
  manual: string;
  onManual: (value: string) => void;
  onVerified: (value: string | null) => void;
}) {
  const [draft, setDraft] = useState(manual);
  const [user, setUser] = useState<User | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, refresh] = useState(0);
  useEffect(() => {
    let active = true;
    setUser(null);
    void database()
      .auth.getUser()
      .then(({ data, error }) => {
        if (!active) return;
        if (error || data.user?.id !== owner)
          setMessage("Unable to verify your current identities.");
        else setUser(data.user);
      })
      .catch(() => {
        if (active) setMessage("Unable to verify your current identities.");
      });
    return () => {
      active = false;
    };
  }, [owner, revision]);
  const id = user && verifiedOrcid(user);
  const linked = user?.identities?.some((i) => i.provider === "custom:orcid");
  const mismatch = !!(id && manual && normalizeOrcid(manual) !== id);
  useEffect(() => {
    onVerified(mismatch ? null : id);
  }, [id, mismatch, onVerified]);
  async function saveManual(value: string) {
    const normalized = normalizeOrcid(value);
    if (value.trim() && !normalized) {
      setMessage("Enter a valid ORCID iD, including its check digit.");
      return;
    }
    setBusy(true);
    try {
      const { error } = await database()
        .from("profiles")
        .update({ orcid: normalized })
        .eq("id", owner)
        .select("id")
        .single();
      if (error) throw error;
      onManual(normalized ?? "");
      setDraft(normalized ?? "");
      setMessage("Profile ORCID updated.");
    } catch {
      setMessage("Could not save your ORCID. Try again.");
    } finally {
      setBusy(false);
    }
  }
  async function link() {
    setBusy(true);
    try {
      const auth = database().auth;
      const session = await auth.getUser();
      if (session.error) throw session.error;
      if (session.data.user?.id !== owner) throw Object.assign(new Error(), {code: "session_not_found"});
      sessionStorage.setItem(
        "orcid-link",
        JSON.stringify({ owner, time: Date.now() }),
      );
      const { error } = await auth.linkIdentity({
        provider: "custom:orcid",
        options: {
          scopes: "openid",
          redirectTo: new URL("/auth/callback?link=orcid", location.origin).href,
        },
      });
      if (error) throw error;
    } catch (error) {
      sessionStorage.removeItem("orcid-link");
      const code = error && typeof error === "object" && "code" in error ? error.code : null;
      setMessage(
        code === "manual_linking_disabled" ? "ORCID account linking is disabled in Scholarium’s authentication settings. Contact hello@scholarium.app." :
        code === "identity_already_exists" ? "This ORCID identity is already linked to an account." :
        code === "session_not_found" ? "Sign in again before connecting ORCID." :
        "Could not start ORCID linking." + (typeof code === "string" && /^[a-z_]{1,60}$/.test(code) ? " Authentication code: " + code : " Please retry."),
      );
      setBusy(false);
    }
  }
  async function disconnect() {
    setBusy(true);
    try {
      const auth = database().auth;
      const fresh = (await auth.getUser()).data.user;
      if (
        !fresh ||
        fresh.id !== owner ||
        !canDisconnectOrcid(fresh, enabledProviders.google)
      )
        throw Error();
      const identity = fresh.identities?.find(
        (i) => i.provider === "custom:orcid",
      );
      if (!identity || (await auth.unlinkIdentity(identity)).error)
        throw Error();
      setUser(null);
      setMessage("ORCID disconnected.");
      refresh((n) => n + 1);
    } catch {
      setMessage(
        "Could not disconnect ORCID. Check your other sign-in method and retry.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="form-section">
      <h2>ORCID identity</h2>
      <p>
        Verification confirms control of an ORCID iD. Affiliation and authorship
        are separate claims.
      </p>
      {user &&
        (linked ? (
          <>
            {mismatch && (
              <p>
                Your saved iD is {manual}. ORCID authenticated {id}.{" "}
                <button disabled={busy} onClick={() => void saveManual(id!)}>
                  Replace saved iD with authenticated iD
                </button>
              </p>
            )}
            {id && !mismatch ? (
              <p>
                <span aria-hidden="true" className="orcid-indicator">
                  ✓{" "}
                </span>
                Verified iD <a href={"https://orcid.org/" + id}>{id}</a>
              </p>
            ) : (
              <p>
                {mismatch
                  ? "Your saved iD remains unverified."
                  : "ORCID linked. The provider identifier could not be verified."}
              </p>
            )}
            {canDisconnectOrcid(user, enabledProviders.google) ? (
              <button disabled={busy} onClick={() => void disconnect()}>
                Disconnect ORCID
              </button>
            ) : (
              <p>Keep ORCID connected to retain your sign-in method.</p>
            )}
          </>
        ) : (
          <div className="auth-methods">
            <label>
              ORCID iD (unverified)
              <input
                value={draft}
                maxLength={64}
                placeholder="0000-0000-0000-000X"
                onChange={(e) => setDraft(e.target.value)}
              />
            </label>
            <button
              disabled={busy || draft === manual}
              onClick={() => void saveManual(draft)}
            >
              Save unverified iD
            </button>
            {enabledProviders.orcid && (
              <button
                className="oauth-button"
                disabled={busy || draft !== manual}
                onClick={() => void link()}
              >
                <img src="/auth/orcid.png" width={20} height={20} alt="" />{" "}
                Verify with ORCID
              </button>
            )}
            {draft !== manual && (
              <p>
                Save your edited iD or restore the saved value before
                verification.
              </p>
            )}
          </div>
        ))}
      <p role="status">
        {message || (!user ? "Checking ORCID identity…" : "")}
      </p>
    </section>
  );
}
