import { Suspense } from "react";
import { Connections } from "../../../../components/connections";
export default function Page() {
  return (
    <Suspense fallback={<p className="loading">Opening connections…</p>}>
      <Connections />
    </Suspense>
  );
}
