"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  workspaceWidgets,
  type WorkspaceDashboard,
  type WorkspaceItem,
  type WorkspaceWidget,
} from "../../../packages/shared-types/src/workspace";
import type { SearchResult } from "../../../packages/shared-types/src/web";
import { api } from "../lib/client";
import {
  initialLayout,
  moveWidget,
  readLayout,
  type DashboardLayout,
} from "../lib/workspace";
import { readerLink, rememberPaper } from "./paper-card";
import { useUser } from "./session";
import { Heading } from "./common";

const links: Record<WorkspaceWidget, [string, string]> = {
  resume: ["/reading", "Reading activity"],
  recent: ["/reading", "Reading activity"],
  projects: ["/projects", "Projects"],
  milestones: ["/projects", "Projects"],
  notes: ["/workspace-search?group=notes", "Search notes"],
  alerts: ["/notifications", "Notifications"],
  following: ["/following", "Manage follows"],
  recommendations: ["/discover", "Discover"],
};
export function WorkspaceHome() {
  const owner = useUser().id;
  const layoutKey = "researcher:dashboard:" + owner;
  const [layout, setLayout] = useState<DashboardLayout>(initialLayout);
  const [dashboard, setDashboard] = useState<WorkspaceDashboard | null>(null);
  const [error, setError] = useState(false);
  const [attempt, retry] = useState(0);
  const [recommendations, setRecommendations] = useState<
    WorkspaceItem[] | null
  >(null);
  const [feedWarnings, setFeedWarnings] = useState<string[]>([]);
  const showRecommendations = !layout.hidden.includes("recommendations");
  useEffect(() => {
    try {
      setLayout(
        readLayout(JSON.parse(localStorage.getItem(layoutKey) ?? "null")),
      );
    } catch {}
  }, [layoutKey]);
  useEffect(() => {
    const controller = new AbortController();
    setError(false);
    void api<WorkspaceDashboard>("/v1/workspace", { signal: controller.signal })
      .then((result) => {
        if (!controller.signal.aborted) setDashboard(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [attempt]);
  useEffect(() => {
    if (!dashboard || !showRecommendations) return;
    const controller = new AbortController();
    setRecommendations(null);
    void api<SearchResult>("/v1/feed", { signal: controller.signal })
      .then((feed) => {
        if (controller.signal.aborted) return;
        setRecommendations(
          feed.papers.slice(0, 4).map((paper) => ({
            id: paper.id,
            title: paper.title,
            detail: paper.reasons?.join(" · "),
            href: readerLink(paper),
            paper,
          })),
        );
        setFeedWarnings(feed.warnings);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setRecommendations([]);
          setFeedWarnings(["Recommendations could not be loaded."]);
        }
      });
    return () => controller.abort();
  }, [dashboard, showRecommendations]);
  function save(next: DashboardLayout) {
    setLayout(next);
    try {
      localStorage.setItem(layoutKey, JSON.stringify(next));
    } catch {}
  }
  return (
    <>
      <Heading
        eyebrow="YOUR RESEARCH SPACE"
        title="Workspace"
        action={
          <Link className="inline-link" href="/workspace-search">
            Search your workspace
          </Link>
        }
      >
        Pick up your reading, check project milestones, and review new
        publication alerts.
      </Heading>
      <details className="dashboard-controls">
        <summary>Customize dashboard</summary>
        <p className="muted">
          Widget order and visibility are saved in this browser for your
          account.
        </p>
        <ul>
          {layout.order.map((key, index) => (
            <li key={key} className="button-row">
              <label className="inline">
                <input
                  type="checkbox"
                  checked={!layout.hidden.includes(key)}
                  onChange={() =>
                    save({
                      ...layout,
                      hidden: layout.hidden.includes(key)
                        ? layout.hidden.filter((item) => item !== key)
                        : [...layout.hidden, key],
                    })
                  }
                />
                {workspaceWidgets[key]}
              </label>
              <button
                type="button"
                disabled={index === 0}
                aria-label={`Move ${workspaceWidgets[key]} earlier`}
                onClick={() => save(moveWidget(layout, key, -1))}
              >
                ↑
              </button>
              <button
                type="button"
                disabled={index === layout.order.length - 1}
                aria-label={`Move ${workspaceWidgets[key]} later`}
                onClick={() => save(moveWidget(layout, key, 1))}
              >
                ↓
              </button>
            </li>
          ))}
        </ul>
        <button type="button" onClick={() => save(initialLayout)}>
          Restore default layout
        </button>
      </details>
      {error && (
        <p role="alert" className="notice error">
          The workspace could not be loaded.{" "}
          <button onClick={() => retry(attempt + 1)}>Retry</button>
        </p>
      )}
      {!dashboard && !error && <p role="status">Loading your workspace…</p>}
      {dashboard && (
        <div className="workspace-widgets">
          {layout.order
            .filter((key) => !layout.hidden.includes(key))
            .map((key) => {
              const items =
                key === "recommendations"
                  ? recommendations
                  : (dashboard.widgets[key] ?? []);
              const unavailable =
                dashboard.unavailable.includes(key) ||
                (key === "recent" && dashboard.historyEnabled === null);
              return (
                <section className="workspace-widget" key={key}>
                  <h2>{workspaceWidgets[key]}</h2>
                  {key === "recommendations" && feedWarnings.length > 0 && (
                    <p className="muted">{feedWarnings.join(" ")}</p>
                  )}
                  {unavailable ? (
                    <p role="status">
                      This widget is temporarily unavailable.{" "}
                      <button onClick={() => retry(attempt + 1)}>Retry</button>
                    </p>
                  ) : key === "recent" && !dashboard.historyEnabled ? (
                    <p>
                      Enable reading history in{" "}
                      <Link href="/settings">Settings</Link> to see recently
                      opened papers.
                    </p>
                  ) : items === null ? (
                    <p role="status">Loading recommendations…</p>
                  ) : items.length ? (
                    <ul>
                      {items.map((item) => (
                        <li key={item.id}>
                          <Link
                            href={item.href}
                            onClick={
                              item.paper
                                ? () => rememberPaper(item.paper!)
                                : undefined
                            }
                          >
                            {item.title}
                          </Link>
                          {item.detail && (
                            <small className="muted">{item.detail}</small>
                          )}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="muted">Nothing to show yet.</p>
                  )}
                  <Link className="inline-link" href={links[key][0]}>
                    {links[key][1]}
                  </Link>
                </section>
              );
            })}
        </div>
      )}
    </>
  );
}
