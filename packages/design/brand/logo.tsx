import Image from "next/image";

export function ScholariumLogo({ mark = false }: { mark?: boolean }) {
  return (
    <Image
      src={mark ? "/brand/scholarium-mark.webp" : "/brand/scholarium.webp"}
      width={mark ? 128 : 700}
      height={mark ? 128 : 120}
      alt="Scholarium"
      unoptimized
    />
  );
}
