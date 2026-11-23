import { Suspense } from "react";
import { PaperComparison } from "../../../../components/paper-comparison";

export default function Page() {
  return (
    <Suspense fallback={<p role="status">Opening paper comparison…</p>}>
      <PaperComparison />
    </Suspense>
  );
}
