import { Suspense } from "react";
import { Reader } from "../../../../components/reader";
export default function Page() {
  return (
    <Suspense fallback={<p className="loading">Opening reader…</p>}>
      <Reader />
    </Suspense>
  );
}
