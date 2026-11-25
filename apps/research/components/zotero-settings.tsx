"use client";
import { useState, useEffect } from "react";
import { api } from "../lib/client";
import { useAction } from "./common";

export function ZoteroSettings() {
  const [expanded, setExpanded] = useState(false);
  const [connected, setConnected] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [key, setKey] = useState("");
  const [name, setName] = useState("");
  const [zotero, setZotero] = useState<
    { key: string; data: { name: string } }[] | null
  >(null);
  const action = useAction();
  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    void api<{ connected: boolean }>("/v1/zotero/status", {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
    })
      .then((result) => {
        if (!controller.signal.aborted) setConnected(result.connected);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [retry]);
  async function zoteroCollections() {
    setZotero(await api("/v1/zotero/collections"));
  }
  return (
    <section className="form-section settings-stack">
      <h2 className="integration-heading">
        <img src="/brand/zotero.png" alt="" />
        Zotero
      </h2>
      <p>Save references from the reader to your personal Zotero library.</p>
      <p className="muted" role="status">
        {failed
          ? "Connection status unavailable."
          : connected === null
            ? "Checking connection…"
            : connected
              ? "Connected"
              : "Disconnected"}
      </p>
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls="zotero-config"
        disabled={action.busy}
        onClick={() => {
          setExpanded(!expanded);
          setKey("");
        }}
      >
        {expanded ? "Close configuration" : "Configure Zotero"}
      </button>
      <div id="zotero-config" hidden={!expanded}>
        {expanded && (
          <div className="settings-stack">
            {failed && (
              <button onClick={() => setRetry((n) => n + 1)}>
                Retry connection check
              </button>
            )}
            {connected === false && (
              <>
                <p>
                  Connect a personal-library read/write key. Scholarium encrypts
                  it on the server.
                </p>
                <p>
                  <a
                    className="inline-link"
                    href="https://www.zotero.org/settings/keys"
                    rel="noreferrer"
                    target="_blank"
                  >
                    Manage keys in Zotero
                  </a>
                </p>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void action.run(async () => {
                      await api("/v1/zotero/connect", {
                        method: "POST",
                        body: JSON.stringify({ apiKey: key }),
                      });
                      setKey("");
                      setConnected(true);
                    }, "Zotero connected.");
                  }}
                >
                  <label>
                    Zotero API key
                    <input
                      type="password"
                      autoComplete="off"
                      value={key}
                      onChange={(e) => setKey(e.target.value)}
                      minLength={16}
                      maxLength={256}
                      required
                    />
                  </label>
                  <button disabled={action.busy}>Connect Zotero</button>
                </form>
              </>
            )}
            {connected === true && (
              <>
                <div className="button-row">
                  <button
                    disabled={action.busy}
                    onClick={() => void action.run(zoteroCollections)}
                  >
                    Load collections
                  </button>
                  <button
                    disabled={action.busy}
                    onClick={() => {
                      if (
                        confirm(
                          "Disconnect Zotero? Your Zotero library will remain unchanged.",
                        )
                      )
                        void action.run(async () => {
                          await api("/v1/zotero", { method: "DELETE" });
                          setZotero(null);
                          setConnected(false);
                        }, "Zotero disconnected.");
                    }}
                  >
                    Disconnect
                  </button>
                </div>
                {zotero?.map((c) => (
                  <p className="tag" key={c.key}>
                    {c.data.name}
                  </p>
                ))}
                {zotero?.length === 100 && (
                  <p className="muted">
                    Showing the first 100 collections. Additional collection
                    pagination is not yet available.
                  </p>
                )}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void action.run(async () => {
                      await api("/v1/zotero/collections", {
                        method: "POST",
                        body: JSON.stringify({
                          name,
                          writeToken: crypto.randomUUID().replaceAll("-", ""),
                        }),
                      });
                      setName("");
                      await zoteroCollections();
                    }, "Collection created in Zotero.");
                  }}
                >
                  <label>
                    New Zotero collection
                    <input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      maxLength={200}
                      required
                    />
                  </label>
                  <button disabled={action.busy || !name.trim()}>
                    Create in Zotero
                  </button>
                </form>
                {zotero?.length === 0 && (
                  <p>No collections in your personal library.</p>
                )}
              </>
            )}
            {action.status}
          </div>
        )}
      </div>
    </section>
  );
}
