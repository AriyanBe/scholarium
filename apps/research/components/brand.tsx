import Image from "next/image";

export function Brand({ mark = false }: { mark?: boolean }) {
  return (
    <span className={mark ? "brand-image brand-image-mark" : "brand-image"}>
      <Image
        src={mark ? "/brand/researcher-mark.webp" : "/brand/researcher.webp"}
        width={mark ? 128 : 627}
        height={mark ? 128 : 183}
        alt="Researcher"
        unoptimized
      />
    </span>
  );
}
