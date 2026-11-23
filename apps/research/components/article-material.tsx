"use client";

import { useState } from "react";
import {
  safeExternalURL,
  type ArticleMaterial,
} from "../../../packages/shared-types/src/web";

export function MaterialPreview({
  item,
  index,
}: {
  item: ArticleMaterial;
  index: number;
}) {
  const [preview, setPreview] = useState(false);
  const [failed, setFailed] = useState(false);
  const original = safeExternalURL(item.url);
  const url = original && new URL(original);
  const image =
    item.kind === "figure" &&
    url &&
    (url.hostname === "europepmc.org" ||
      url.hostname === "www.ebi.ac.uk" ||
      url.hostname === "pmc.ncbi.nlm.nih.gov" ||
      url.hostname === "cdn.ncbi.nlm.nih.gov") &&
    /\.(png|jpg|jpeg|gif|webp)$/i.test(url.pathname)
      ? original
      : null;
  return (
    <figure
      className="article-material"
      aria-labelledby={`article-material-${index}`}
    >
      <figcaption>
        <h3 id={`article-material-${index}`} tabIndex={-1}>
          {item.label}
        </h3>
        {item.caption && <p>{item.caption}</p>}
      </figcaption>
      {item.rows && (
        <details>
          <summary>Show table preview</summary>
          <div
            className="article-table"
            tabIndex={0}
            role="region"
            aria-label={item.label + " preview"}
          >
            <table aria-label={item.label}>
              <tbody>
                {item.rows.map((row, i) => (
                  <tr key={i}>
                    {row.map((cell, j) =>
                      cell.heading ? (
                        <th key={j}>{cell.text}</th>
                      ) : (
                        <td key={j}>{cell.text}</td>
                      ),
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <small>
            Up to 40 rows and 16 columns from the structured article. See the
            original for complete layout.
          </small>
        </details>
      )}
      {image && (
        <>
          <button
            type="button"
            aria-expanded={preview}
            onClick={() => setPreview(!preview)}
          >
            {preview ? "Hide figure preview" : "Show figure preview"}
          </button>
          {preview && !failed && (
            <img
              src={image}
              alt={item.label}
              referrerPolicy="no-referrer"
              onError={() => setFailed(true)}
            />
          )}
          {preview && failed && (
            <p role="status">The source image could not be loaded.</p>
          )}
        </>
      )}
      {url && (
        <p>
          <a href={url.href} target="_blank" rel="noreferrer">
            {image ? "Open full-size figure" : "Open original resource"} ↗
          </a>
        </p>
      )}
    </figure>
  );
}
