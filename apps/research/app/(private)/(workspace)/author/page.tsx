import { Suspense } from "react";
import { AuthorPublications } from "../../../../components/author-publications";

export default function Page() {
  return (
    <Suspense fallback={<p role="status">Opening author timeline…</p>}>
      <AuthorPublications />
    </Suspense>
  );
}
