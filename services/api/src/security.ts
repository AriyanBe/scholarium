import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
export function validEncryptionKey(key: string): boolean {
  return (
    /^[A-Za-z0-9+/]{43}=$/.test(key) &&
    Buffer.from(key, "base64").length === 32 &&
    Buffer.from(key, "base64").toString("base64") === key
  );
}
export function seal(value: string, userId: string, key: string): string {
  const bytes = Buffer.from(key, "base64");
  if (!validEncryptionKey(key))
    throw new Error("Integration encryption is not configured");
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", bytes, iv);
  c.setAAD(Buffer.from(userId));
  return Buffer.concat([
    iv,
    c.update(value, "utf8"),
    c.final(),
    c.getAuthTag(),
  ]).toString("base64");
}
export function unseal(value: string, userId: string, key: string): string {
  if (!validEncryptionKey(key))
    throw new Error("Integration encryption is not configured");
  const b = Buffer.from(value, "base64");
  const d = createDecipheriv(
    "aes-256-gcm",
    Buffer.from(key, "base64"),
    b.subarray(0, 12),
  );
  d.setAAD(Buffer.from(userId));
  d.setAuthTag(b.subarray(-16));
  return Buffer.concat([d.update(b.subarray(12, -16)), d.final()]).toString(
    "utf8",
  );
}
export function httpsURL(value: string): string | null {
  try {
    const u = new URL(value);
    return u.protocol === "https:" && !u.username && !u.password
      ? u.toString()
      : null;
  } catch {
    return null;
  }
}
