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
  position: z.string().trim().min(1).max(200).optional(),
  acknowledged: z.literal(true, {
    error: "Acknowledge the terms and privacy notice to continue.",
  }),
});
export const usernameInput = z.string().trim().regex(/^[A-Za-z0-9_-]{3,30}$/, "Use 3–30 letters, numbers, underscores or hyphens.").refine(value => !["admin","administrator","scholarium","support","moderator","root","system","security","staff","official"].includes(value.toLowerCase()), "This username is reserved.");
export const onboardingStatus = z.object({
  complete: z.boolean(),
  position: z.string().nullable().optional(),
  username: z.string().optional(),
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
