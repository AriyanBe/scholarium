import { ScholariumLogo } from "../../../packages/design/brand/logo";

export function Brand({ mark = false }: { mark?: boolean }) {
  return (
    <span className={mark ? "brand-image brand-image-mark" : "brand-image"}>
      <ScholariumLogo mark={mark} />
    </span>
  );
}
