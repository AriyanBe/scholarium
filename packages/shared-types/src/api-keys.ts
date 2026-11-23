/** Public configuration validation, safe for inclusion in browser bundles. */
export function isPublishableKey(key: string): boolean {
  if (key.startsWith("sb_publishable_")) return key.length > 20;
  try {
    return (
      JSON.parse(atob(key.split(".")[1]!.replace(/-/g, "+").replace(/_/g, "/")))
        .role === "anon"
    );
  } catch {
    return false;
  }
}
