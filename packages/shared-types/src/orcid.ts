import type { User } from "@supabase/supabase-js";

export function verifiedOrcid(user: User) {
  const identity = user.identities?.find(
    (i) => i.provider === "custom:orcid" && i.user_id === user.id,
  );
  if (!identity) return null;
  return normalizeOrcid(identity.id);
}

export function normalizeOrcid(raw: unknown) {
  const id =
    typeof raw === "string"
      ? raw
          .trim()
          .toUpperCase()
          .replace(/^HTTPS:\/\/ORCID\.ORG\//, "")
      : "";
  if (!/^\d{4}-\d{4}-\d{4}-\d{3}[0-9X]$/.test(id)) return null;
  const digits = id.replaceAll("-", "");
  let total = 0;
  for (const digit of digits.slice(0, -1)) total = (total + Number(digit)) * 2;
  const check = (12 - (total % 11)) % 11;
  return digits.endsWith(check === 10 ? "X" : String(check)) ? id : null;
}

export function profileOrcid(user: User, manual: string | null) {
  const verified = verifiedOrcid(user);
  return verified && (!manual || normalizeOrcid(manual) === verified)
    ? verified
    : null;
}
