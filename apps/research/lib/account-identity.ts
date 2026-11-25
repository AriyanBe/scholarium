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

export {normalizeOrcid, verifiedOrcid} from "../../../packages/shared-types/src/orcid.js";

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
