import { z } from "zod";

const clean = (value: string) => value.trim().replace(/\s+/g, " ");
export const displayNameSchema = z
  .string()
  .transform(clean)
  .pipe(
    z
      .string()
      .min(1, "Enter a display name.")
      .max(120, "Use up to 120 characters for your display name."),
  );
export const interestsSchema = z
  .array(z.string().max(1000))
  .max(50, "Enter up to 50 interests.")
  .transform((values) => {
    const terms = new Map<string, string>();
    for (const value of values) {
      const term = clean(value);
      if (term && !terms.has(term.toLowerCase()))
        terms.set(term.toLowerCase(), term);
    }
    return [...terms.values()];
  })
  .pipe(
    z
      .array(z.string().max(100, "Use up to 100 characters per interest."))
      .min(1, "Enter at least one research interest."),
  );
export const onboardingInput = z.object({
  displayName: displayNameSchema,
  interests: interestsSchema,
  acknowledged: z.literal(true, {
    error: "Acknowledge the terms and privacy notice to continue.",
  }),
});
export const onboardingStatus = z.object({
  complete: z.boolean(),
  displayName: z.string(),
  interests: z.array(z.string()),
});
export type OnboardingStatus = z.infer<typeof onboardingStatus>;

export function accountUsername(userId: string) {
  return "scholar-" + userId.toLowerCase().replaceAll("-", "");
}

export function accountDisplayName(
  name: string | null | undefined,
  username: string | null | undefined,
) {
  return name?.trim() || username || "Your account";
}

export function workspaceRedirect(
  path: string,
  state: "guest" | "pending" | "complete",
) {
  if (path === "/auth" || path.startsWith("/auth/")) return null;
  if (state === "guest") return "/auth";
  if (path === "/onboarding") return state === "complete" ? "/workspace" : null;
  return state === "pending" ? "/onboarding" : null;
}
