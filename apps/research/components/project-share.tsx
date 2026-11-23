"use client";

import { useState } from "react";
import { database } from "../lib/client";
import { useUser } from "./session";
import { useAction } from "./common";

export function ProjectShare({
  id,
  kind,
}: {
  id: string;
  kind: "paper" | "highlight";
}) {
  const owner = useUser().id;
  const [open, setOpen] = useState(false);
  const [destinations, setDestinations] = useState<
    { id: string; title: string }[]
  >([]);
  const action = useAction();
  return (
    <details
      onToggle={(event) => {
        const expanded = event.currentTarget.open;
        setOpen(expanded);
        if (!expanded) return;
        void action.run(async () => {
          const db = database();
          const membership = await db
            .from("project_members")
            .select("project_id")
            .eq("user_id", owner)
            .eq("role", "editor")
            .not("accepted_at", "is", null)
            .limit(100);
          if (membership.error) throw membership.error;
          const [owned, editable] = await Promise.all([
            db
              .from("research_projects")
              .select("id,title")
              .eq("user_id", owner)
              .eq("archived", false)
              .order("title")
              .limit(100),
            membership.data.length
              ? db
                  .from("research_projects")
                  .select("id,title")
                  .in(
                    "id",
                    membership.data.map((row) => row.project_id),
                  )
                  .eq("archived", false)
                  .order("title")
                  .limit(100)
              : Promise.resolve({ data: [], error: null }),
          ]);
          if (owned.error || editable.error)
            throw owned.error ?? editable.error;
          setDestinations([...owned.data, ...editable.data]);
        });
      }}
    >
      <summary>
        {kind === "paper"
          ? "Share paper with a project"
          : "Share highlight with a project"}
      </summary>
      {open && (
        <>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const values = new FormData(event.currentTarget);
              const project = String(values.get("project") ?? "");
              if (!project) return;
              void action.run(async () => {
                const { error } =
                  kind === "paper"
                    ? await database().rpc("share_project_paper", {
                        project,
                        saved: id,
                      })
                    : await database().rpc("share_project_highlight", {
                        project,
                        annotation: id,
                        note: String(values.get("note") ?? ""),
                      });
                if (error?.code === "23505")
                  throw Error("This item is already shared with that project.");
                if (error) throw error;
              }, "Shared with project members.");
            }}
          >
            <label>
              Project
              <select defaultValue="" name="project" required>
                <option value="">Choose a project</option>
                {destinations.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title}
                  </option>
                ))}
              </select>
            </label>
            {kind === "highlight" && (
              <label>
                Note to share with this excerpt
                <textarea name="note" maxLength={2000} />
              </label>
            )}
            <p className="muted">
              {kind === "highlight"
                ? "Shares the selected text (up to 500 characters), its reading location, and the note above."
                : "Shares this paper’s bibliographic metadata. Your library record stays private."}
            </p>
            <button disabled={action.busy || !destinations.length}>
              Share with project members
            </button>
          </form>
          {action.status}
        </>
      )}
    </details>
  );
}
