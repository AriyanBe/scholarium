"use client";
import { useState } from "react";
export function useAction() {
  const [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [failed, setFailed] = useState(false);
  async function run(work: () => Promise<void>, success?: string) {
    setBusy(true);
    setMessage("");
    setFailed(false);
    try {
      await work();
      if (success) setMessage(success);
    } catch (e) {
      setMessage(
        e instanceof Error
          ? e.message
          : typeof e === "object" && e && "message" in e
            ? String(e.message)
            : "Unable to complete this request.",
      );
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return {
    run,
    busy,
    message,
    setMessage,
    status: (
      <>
        {message && (
          <div
            className={"notice " + (failed ? "error" : "")}
            role={failed ? "alert" : "status"}
          >
            {message}
          </div>
        )}
      </>
    ),
  };
}
export function Empty({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="empty">
      <h2>{title}</h2>
      <p>{children}</p>
    </div>
  );
}
export function Heading({
  eyebrow,
  title,
  children,
  action,
}: {
  eyebrow: string;
  title: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p>{children}</p>
      </div>
      {action}
    </div>
  );
}
