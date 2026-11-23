export function assertPublicEnvironment(
  env: Record<string, string | undefined>,
) {
  for (const [name, value] of Object.entries(env)) {
    if (!name.startsWith("NEXT_PUBLIC_") || !value) continue;
    if (
      /SECRET|SERVICE_ROLE|ENCRYPTION|PASSWORD/.test(name) ||
      value.startsWith("sb_secret_")
    )
      throw Error(
        "A privileged value is assigned to public frontend configuration. Remove it before starting or building.",
      );
    if (/SUPABASE_(ANON|PUBLISHABLE)_KEY$/.test(name)) {
      let allowed = value.startsWith("sb_publishable_") && value.length > 20;
      try {
        allowed ||=
          JSON.parse(
            atob(value.split(".")[1]!.replace(/-/g, "+").replace(/_/g, "/")),
          ).role === "anon";
      } catch {}
      if (!allowed)
        throw Error(
          "Frontend Supabase configuration requires a publishable key, never a privileged key.",
        );
    }
  }
}
