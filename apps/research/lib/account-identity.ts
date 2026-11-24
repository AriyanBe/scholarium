import type { User } from "@supabase/supabase-js";
import { usernameInput } from "../../../packages/shared-types/src/onboarding";

export function usernameControls(
  current: string,
  draft: string,
  available: string | null,
  busy: boolean,
) {
  const name = draft.trim();
  const check =
    !busy &&
    usernameInput.safeParse(name).success &&
    name.toLowerCase() !== current.toLowerCase();
  return { check, save: check && available === name };
}

export function verifiedOrcid(user: User) {
  const identity = user.identities?.find(
    (i) => i.provider === "custom:orcid" && i.user_id === user.id,
  );
  if (!identity) return null;
  const raw = identity.id;
  const id =
    typeof raw === "string" ? raw.replace(/^https:\/\/orcid\.org\//, "") : "";
  if (!/^\d{4}-\d{4}-\d{4}-\d{3}[0-9X]$/.test(id)) return null;
  const digits = id.replaceAll("-", "");
  let total = 0;
  for (const digit of digits.slice(0, -1)) total = (total + Number(digit)) * 2;
  const check = (12 - (total % 11)) % 11;
  return digits.endsWith(check === 10 ? "X" : String(check)) ? id : null;
}

export function canDisconnectOrcid(user: User, googleEnabled: boolean) {
  return (
    user.identities?.some(
      (i) =>
        i.user_id === user.id &&
        ((i.provider === "email" &&
          !!user.email_confirmed_at &&
          !!user.email &&
          i.identity_data?.email === user.email) ||
          (i.provider === "google" && googleEnabled)),
    ) ?? false
  );
}
