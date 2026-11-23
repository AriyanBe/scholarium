import Image from "next/image";

export function Wordmark() {
  return (
    <a className="wordmark" href="/" aria-label="Researcher home">
      <Image
        src="/brand/researcher.webp"
        width={627}
        height={183}
        alt="Researcher"
        unoptimized
      />
    </a>
  );
}
