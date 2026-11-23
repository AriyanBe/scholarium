import { Suspense } from "react";
import { ResearchGraph } from "../../../../components/research-graph";

export default function Page() {
  return (
    <Suspense fallback={<p role="status">Opening the knowledge graph…</p>}>
      <ResearchGraph />
    </Suspense>
  );
}
