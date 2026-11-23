"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { api, allRows, database } from "../../../../lib/client";
import type {
  DirectoryItem,
  Follow,
} from "../../../../../../packages/shared-types/src/web";
import { safeExternalURL } from "../../../../../../packages/shared-types/src/web";
import { Heading, Empty, useAction } from "../../../../components/common";
export default function Page() {
  const [kind, setKind] = useState<"journal" | "author">("journal"),
    [query, setQuery] = useState(""),
    [results, setResults] = useState<DirectoryItem[]>([]),
    [follows, setFollows] = useState<Follow[]>([]);
  const action = useAction();
  useEffect(() => {
    void action.run(async () =>
      setFollows(await allRows<Follow>("research_follows")),
    );
  }, []);
  return (
    <>
      <Heading eyebrow="YOUR RESEARCH, IN CONTEXT" title="Follow the work.">
        Keep up with journals and authors. Author identities come from OpenAlex;
        matching a name never proves authorship.
      </Heading>
      <div className="tabs">
        {(["journal", "author"] as const).map((k) => (
          <button
            key={k}
            aria-pressed={k === kind}
            onClick={() => {
              setKind(k);
              setResults([]);
            }}
          >
            {k === "journal" ? "Journals" : "Authors"}
          </button>
        ))}
      </div>
      <form
        className="search-form"
        onSubmit={(e) => {
          e.preventDefault();
          void action.run(async () =>
            setResults(
              (
                await api<{ items: DirectoryItem[] }>(
                  "/v1/directory?" + new URLSearchParams({ kind, q: query }),
                )
              ).items,
            ),
          );
        }}
      >
        <input
          aria-label={"Find " + kind}
          minLength={2}
          maxLength={200}
          placeholder={kind === "journal" ? "Nature Genetics" : "Author name"}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          required
        />
        <button className="primary" disabled={action.busy}>
          Find {kind === "journal" ? "journals" : "authors"}
        </button>
      </form>
      {action.status}
      <div className="two-column">
        <section>
          {results.map((item) => {
            const follow = follows.find((f) => f.provider_id === item.id);
            return (
              <article key={item.id} className="paper-row">
                <h2>{item.name}</h2>
                <p className="muted">
                  {item.detail || "No additional affiliation or ISSN supplied."}
                </p>
                <div className="button-row">
                  {kind === "author" && (
                    <Link
                      href={"/author?" + new URLSearchParams({ id: item.id })}
                    >
                      Publication timeline
                    </Link>
                  )}
                  <button
                    disabled={action.busy}
                    onClick={() =>
                      void action.run(async () => {
                        if (follow) {
                          const { error } = await database()
                            .from("research_follows")
                            .delete()
                            .eq("id", follow.id);
                          if (error) throw error;
                          setFollows((rows) =>
                            rows.filter((f) => f.id !== follow.id),
                          );
                        } else {
                          const { data, error } = await database()
                            .from("research_follows")
                            .insert({
                              kind,
                              provider_id: item.id,
                              label: item.name,
                            })
                            .select()
                            .single();
                          if (error) throw error;
                          setFollows((rows) => [...rows, data]);
                        }
                      })
                    }
                  >
                    {follow ? "Unfollow" : "Follow"}
                  </button>
                  {safeExternalURL(item.url) && (
                    <a
                      className="inline-link"
                      href={item.url}
                      rel="noreferrer"
                      target="_blank"
                    >
                      Original record ↗
                    </a>
                  )}
                </div>
              </article>
            );
          })}
          {!results.length && !action.busy && (
            <Empty title="Find your field.">
              Search the authoritative directory. Followed publications will be
              included when you refresh Discover.
            </Empty>
          )}
        </section>
        <aside>
          <div className="side-note">
            <h3>Your reading orbit.</h3>
            <p>
              Following a journal is free and does not grant a publisher
              subscription. Authorship metadata can have errors; inspect the
              original record.
            </p>
          </div>
          {follows.map((f) => (
            <div className="annotation" key={f.id}>
              <p>{f.label}</p>
              <small>
                {f.kind} · {f.provider_id}
              </small>
              <button
                className="text-button"
                disabled={action.busy}
                onClick={() =>
                  void action.run(async () => {
                    const { error } = await database()
                      .from("research_follows")
                      .delete()
                      .eq("id", f.id);
                    if (error) throw error;
                    setFollows((rows) => rows.filter((x) => x.id !== f.id));
                  })
                }
              >
                Unfollow
              </button>
            </div>
          ))}
        </aside>
      </div>
    </>
  );
}
