"use client";

import { useState } from "react";
import Markdown from "react-markdown";
import katex from "katex";
import { safeExternalURL } from "../../../packages/shared-types/src/web";
import { useAction } from "./common";

export function NotePreview({ source }: { source: string }) {
  return (
    <div className="note-preview">
      <Markdown
        skipHtml
        disallowedElements={["img"]}
        urlTransform={(url) => safeExternalURL(url) ?? ""}
        components={{
          a({ children, href }) {
            return href ? (
              <a href={href} target="_blank" rel="noreferrer">
                {children}
              </a>
            ) : (
              <span>{children}</span>
            );
          },
          code({ children, className }) {
            if (
              className === "language-math" &&
              typeof children === "string" &&
              children.length <= 2000
            ) {
              try {
                const math = katex.renderToString(children, {
                  displayMode: true,
                  output: "mathml",
                  trust: false,
                  maxExpand: 200,
                  maxSize: 20,
                  throwOnError: true,
                });
                return (
                  <span
                    className="note-equation"
                    dangerouslySetInnerHTML={{ __html: math }}
                  />
                );
              } catch {
                return <code>{children}</code>;
              }
            }
            return <code>{children}</code>;
          },
        }}
      >
        {source}
      </Markdown>
    </div>
  );
}

export function ReaderNote({
  owner,
  paperId,
  location,
  save,
}: {
  owner: string;
  paperId: string;
  location: string;
  save(note: string): Promise<void>;
}) {
  const key = `researcher:reader-note:${owner}:${paperId}`;
  const [note, setNote] = useState(() => {
    try {
      return localStorage.getItem(key)?.slice(0, 10000) ?? "";
    } catch {
      return "";
    }
  });
  const [durable, setDurable] = useState(true);
  const [preview, showPreview] = useState(false);
  const action = useAction();
  function storeDraft(value: string) {
    setNote(value);
    try {
      if (value) localStorage.setItem(key, value);
      else localStorage.removeItem(key);
      setDurable(true);
    } catch {
      setDurable(false);
    }
  }
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!note.trim() || action.busy) return;
        void action.run(async () => {
          await save(note);
          storeDraft("");
          showPreview(false);
        }, "Note saved.");
      }}
    >
      <label>
        Private note
        <textarea
          value={note}
          onChange={(event) => storeDraft(event.target.value)}
          maxLength={10000}
          disabled={action.busy}
          rows={5}
          required
        />
      </label>
      <p className="muted">
        Attachment: {location}. Markdown and fenced math blocks are supported.
      </p>
      {note && (
        <p className="muted" role="status">
          {durable
            ? "Draft stored on this device."
            : "Device storage is unavailable. Save before you leave."}
        </p>
      )}
      <div className="button-row">
        <button disabled={action.busy || !note.trim()}>Save note</button>
        <button
          type="button"
          aria-expanded={preview}
          disabled={!note.trim()}
          onClick={() => showPreview(!preview)}
        >
          Preview
        </button>
      </div>
      {preview && <NotePreview source={note} />}
      {action.status}
    </form>
  );
}
