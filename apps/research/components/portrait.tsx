import Image from "next/image";
import { isAvatarId } from "../../../packages/shared-types/src/avatars";

export function Portrait({
  value,
  name,
  size = 30,
}: {
  value: unknown;
  name: string;
  size?: number;
}) {
  return isAvatarId(value) ? (
    <Image
      className="avatar"
      src={`/avatars/${value}.webp`}
      unoptimized
      width={size}
      height={size}
      alt=""
      style={{ width: size, height: size }}
    />
  ) : (
    <span className="avatar" aria-hidden style={{ width: size, height: size }}>
      {Array.from(name)[0]?.toUpperCase()}
    </span>
  );
}
