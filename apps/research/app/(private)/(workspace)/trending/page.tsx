"use client";

import { useEffect, useState } from "react";
import {
  researchDisciplines,
  type TrendingResult,
} from "../../../../../../packages/shared-types/src/web";
import { publicationFeed } from "../../../../lib/publication-feed";
import { Empty, Heading, useAction } from "../../../../components/common";
import { PaperCard } from "../../../../components/paper-card";

export default function Page() {
  const [result, setResult] = useState<TrendingResult | null>(null);
  const action = useAction();
  async function load(discipline: string, days: string) {
    setResult(null);
    setResult(
      await publicationFeed<TrendingResult>("/v1/trending?" + new URLSearchParams({ discipline, days })),
    );
  }
  useEffect(() => {
    void action.run(() => load("11", "30"));
  }, []);
  return (
    <>
      <Heading eyebrow="SCIENTIFIC DISCOVERY" title="Trending papers">
        Recently published work with recorded citations in its OpenAlex
        discipline.
      </Heading>
      <form
        className="filters trending-filters"
        onSubmit={(event) => {
          event.preventDefault();
          const fields = new FormData(event.currentTarget);
          void action.run(() =>
            load(String(fields.get("discipline")), String(fields.get("days"))),
          );
        }}
      >
        <label>
          Discipline
          <select name="discipline" defaultValue="11">
            {Object.entries(researchDisciplines).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Publication window
          <select name="days" defaultValue="30">
            {["7", "30", "90"].map((day) => (
              <option key={day} value={day}>
                {day} days
              </option>
            ))}
          </select>
        </label>
        <button disabled={action.busy}>Show papers</button>
      </form>
      <details className="form-section">
        <summary>How rankings are calculated</summary>
        <p>
          Within the selected field and window, Scholarium takes up to 80
          candidates by recorded citations, then divides each count by days
          since publication, with a minimum of seven days. Publication dates and
          citation counts can lag, especially for recent work. The ranking
          measures indexed scholarly attention.
        </p>
      </details>
      {action.busy && <p role="status">Checking recent publications…</p>}
      {action.status}
      {result?.papers.map((paper) => (
        <PaperCard paper={paper} key={paper.id} />
      ))}
      {result && !result.papers.length && (
        <Empty title="No ranked papers in this window.">
          Try a longer publication window.
        </Empty>
      )}
    </>
  );
}
