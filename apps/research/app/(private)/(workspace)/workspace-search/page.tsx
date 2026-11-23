import { WorkspaceSearchPage } from "../../../../components/workspace-search";
import {
  workspaceGroups,
  type WorkspaceGroup,
} from "../../../../../../packages/shared-types/src/workspace";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; group?: string }>;
}) {
  const params = await searchParams;
  const query = typeof params.q === "string" ? params.q.slice(0, 120) : "";
  const group = workspaceGroups.find(
    (item): item is WorkspaceGroup => item === params.group,
  );
  return (
    <WorkspaceSearchPage
      key={query + ":" + group}
      initialQuery={query}
      initialGroup={group}
    />
  );
}
