import type { Paper } from "./index.js";

export const workspaceWidgets = {
  resume: "Continue reading",
  recent: "Recently viewed",
  projects: "Active projects",
  milestones: "Upcoming milestones",
  notes: "Recent notes",
  alerts: "Citation and publication alerts",
  following: "Followed authors and journals",
  recommendations: "Recommended publications",
} as const;
export type WorkspaceWidget = keyof typeof workspaceWidgets;
export type WorkspaceItem = {
  id: string;
  title: string;
  detail?: string;
  href: string;
  paper?: Paper;
};
export type WorkspaceDashboard = {
  widgets: Partial<Record<WorkspaceWidget, WorkspaceItem[]>>;
  unavailable: WorkspaceWidget[];
  historyEnabled: boolean | null;
};
export const workspaceGroups = [
  "papers",
  "projects",
  "notes",
  "highlights",
  "datasets",
  "bibliographies",
] as const;
export type WorkspaceGroup = (typeof workspaceGroups)[number];
export type WorkspaceSearch = {
  groups: Partial<Record<WorkspaceGroup, WorkspaceItem[]>>;
  unavailable: WorkspaceGroup[];
};
