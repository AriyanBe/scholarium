"use client";

import { useState } from "react";
import {
  normalizeDOI,
  normalizePMID,
  type Paper,
} from "../../../packages/shared-types/src/index";
import { canonicalPaperId } from "../../../packages/shared-types/src/web";
import { api, database, download, savedPaper } from "../lib/client";
import { useAction } from "./common";

async function alreadySaved(paper: Paper) {
  if (await savedPaper(paper)) return true;
  for (const [field, value] of [
    ["pmid", paper.pmid],
    ["doi", paper.doi],
  ] as const) {
    if (!value) continue;
    const { data, error } = await database()
      .from("saved_papers")
      .select("id")
      .eq("metadata->>" + field, value)
      .limit(1);
    if (error) throw error;
    if (data.length) return true;
  }
  return false;
}

type Method = "identifier" | "manual" | "bibtex" | "ris";
type Preview = { papers: Paper[]; skipped: number };
const manualFields = [
  ["title", "Title", 1000],
  ["authors", "Authors (separate with semicolons)", 2000],
  ["journal", "Journal", 500],
  ["year", "Publication year", 4],
  ["doi", "DOI", 300],
  ["pmid", "PMID", 12],
  ["pmcid", "PMCID", 16],
  ["url", "HTTPS source link", 2048],
] as const;
const post = (body: object): RequestInit => ({
  method: "POST",
  body: JSON.stringify(body),
});

async function preview(method: Method, fields: FormData): Promise<Preview> {
  const get = (name: string) => String(fields.get(name) ?? "").trim();
  if (method === "identifier") {
    const value = get("identifier");
    const doi = normalizeDOI(value);
    const pmcid = /^(?:pmcid:\s*)?(PMC\d{1,12})$/i.exec(value)?.[1];
    const pmid = normalizePMID(value.replace(/^pmid:\s*/i, ""));
    const ref = doi
      ? "doi:" + doi
      : pmcid
        ? "pmcid:" + pmcid.toUpperCase()
        : pmid
          ? "pmid:" + pmid
          : null;
    if (!ref) throw Error("Enter a DOI, PMID or PMCID.");
    const { paper } = await api<{ paper: Paper }>(
      "/v1/paper?" + new URLSearchParams({ ref }),
    );
    return { papers: [paper], skipped: 0 };
  }
  if (method === "manual")
    return api(
      "/v1/citation-preview",
      post({
        format: method,
        record: {
          ...Object.fromEntries(
            manualFields.map(([field]) => [field, get(field)]),
          ),
          authors: get("authors")
            .split(";")
            .map((name) => name.trim())
            .filter(Boolean),
          year: get("year") ? Number(get("year")) : null,
        },
      }),
    );
  const file = fields.get("file");
  if (!(file instanceof File) || !file.size || file.size > 64000)
    throw Error("Choose a citation file up to 64 KB.");
  return api(
    "/v1/citation-preview",
    post({ format: method, source: await file.text() }),
  );
}

export function ReferenceManager({
  onSaved,
  initialMethod = "identifier",
}: {
  onSaved(): Promise<void>;
  initialMethod?: Method;
}) {
  const [method, setMethod] = useState<Method>(initialMethod);
  const [result, setResult] = useState<Preview | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [style, setStyle] = useState<"apa" | "vancouver">("apa");
  const [output, setOutput] = useState("");
  const action = useAction();
  const active =
    result?.papers.filter((paper) => selected.includes(paper.id)) ?? [];
  async function saveSelected() {
    let imported = 0;
    let duplicates = 0;
    try {
      for (const paper of active) {
        if (await alreadySaved(paper)) {
          duplicates++;
          continue;
        }
        const { error } = await database().rpc("save_library_item", {
          paper: { ...paper, id: canonicalPaperId(paper) },
          expected_revision: 0,
        });
        if (error) {
          if (error.code === "40001" && (await alreadySaved(paper))) {
            duplicates++;
            continue;
          }
          throw Error(
            `Import stopped after saving ${imported}. Review the selection and retry.`,
          );
        }
        imported++;
      }
      action.setMessage(
        `Saved ${imported}. Skipped ${duplicates} already in your library.`,
      );
    } finally {
      if (imported) await onSaved();
    }
  }
  return (
    <section className="form-section">
      <h2>Add references to your library</h2>
      <form
        key={method}
        onSubmit={(event) => {
          event.preventDefault();
          const fields = new FormData(event.currentTarget);
          setResult(null);
          setOutput("");
          void action.run(async () => {
            const next = await preview(method, fields);
            if (!next.papers.length)
              throw Error("The file did not contain usable references.");
            setResult(next);
            setSelected(next.papers.map((paper) => paper.id));
          });
        }}
      >
        <label>
          Entry method
          <select
            value={method}
            disabled={action.busy}
            onChange={(event) => {
              setMethod(event.target.value as Method);
              setResult(null);
              setOutput("");
            }}
          >
            <option value="identifier">Look up an identifier</option>
            <option value="manual">Manual entry</option>
            <option value="bibtex">Import BibTeX</option>
            <option value="ris">Import RIS</option>
          </select>
        </label>
        {method === "identifier" ? (
          <label>
            DOI, PMID or PMCID
            <input name="identifier" maxLength={300} required />
          </label>
        ) : method === "manual" ? (
          <div className="form-grid">
            {manualFields.map(([field, label, length]) => (
              <label key={field}>
                {label}
                <input
                  name={field}
                  maxLength={length}
                  required={field === "title"}
                />
              </label>
            ))}
          </div>
        ) : (
          <label>
            Citation file
            <input
              name="file"
              type="file"
              accept={method === "bibtex" ? ".bib,.bibtex" : ".ris"}
              required
            />
          </label>
        )}
        <button disabled={action.busy}>Preview references</button>
      </form>
      {action.status}
      {result && (
        <>
          <p>
            {result.papers.length} references available
            {result.skipped
              ? `, ${result.skipped} duplicate or incomplete records skipped`
              : ""}
            .
          </p>
          {result.papers.map((paper) => (
            <label className="reference-choice" key={paper.id}>
              <input
                type="checkbox"
                checked={selected.includes(paper.id)}
                disabled={action.busy}
                onChange={(event) => {
                  setSelected(
                    event.target.checked
                      ? [...selected, paper.id]
                      : selected.filter((id) => id !== paper.id),
                  );
                  setOutput("");
                }}
              />
              {paper.title}
            </label>
          ))}
          <div className="button-row">
            <button
              disabled={!active.length || action.busy}
              onClick={() => void action.run(saveSelected)}
            >
              Save selected
            </button>
            <label>
              Citation style
              <select
                value={style}
                disabled={action.busy}
                onChange={(event) => {
                  setStyle(event.target.value as typeof style);
                  setOutput("");
                }}
              >
                <option value="apa">APA</option>
                <option value="vancouver">Vancouver</option>
              </select>
            </label>
            <button
              disabled={!active.length || action.busy}
              onClick={() =>
                void action.run(async () => {
                  const papers = active.map(
                    ({
                      id,
                      title,
                      authors,
                      published,
                      doi,
                      pmid,
                      journal,
                      kind,
                    }) => ({
                      id,
                      title,
                      authors,
                      published,
                      doi,
                      pmid,
                      journal,
                      kind,
                    }),
                  );
                  const formatted = await api<{ text: string }>(
                    "/v1/bibliography",
                    post({ style, papers }),
                  );
                  setOutput(formatted.text);
                })
              }
            >
              Format selected
            </button>
          </div>
          {output && (
            <>
              <label>
                Formatted bibliography
                <textarea readOnly rows={5} value={output} />
              </label>
              <div className="button-row">
                <button
                  onClick={() =>
                    void action.run(
                      () => navigator.clipboard.writeText(output),
                      "Bibliography copied.",
                    )
                  }
                >
                  Copy
                </button>
                <button
                  onClick={() =>
                    download("scholarium-bibliography.txt", output)
                  }
                >
                  Download
                </button>
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
