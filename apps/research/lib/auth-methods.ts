export const enabledProviders = {
  google: process.env.NEXT_PUBLIC_AUTH_GOOGLE === "true",
  orcid: process.env.NEXT_PUBLIC_AUTH_ORCID === "true",
  phone: process.env.NEXT_PUBLIC_AUTH_PHONE === "true",
};
export function oauthProvider(name: string | null) {
  if (name === "google" && enabledProviders.google) return "google";
  if (name === "orcid" && enabledProviders.orcid) return "custom:orcid";
  return null;
}

// Production serves the application on www. Its apex alias forwards the complete
// callback to www, where the browser that started PKCE keeps its verifier.
export function oauthCallbackURL(
  origin: string,
  siteURL = process.env.NEXT_PUBLIC_SITE_URL,
) {
  let callbackOrigin = origin;
  if (
    origin === "https://www.scholarium.app" &&
    /^https:\/\/scholarium\.app\/?$/.test(siteURL ?? "")
  ) {
    callbackOrigin = "https://scholarium.app";
  }
  return new URL("/auth/callback?oauth=1", callbackOrigin).href;
}

export function authFlow(path: string, search: string) {
  const params = new URLSearchParams(search);
  return (path !== "/auth" && !path.startsWith("/auth/")) ||
    path === "/auth/provider" ||
    (path === "/auth/callback" &&
      (params.get("oauth") === "1" || params.get("link") === "orcid" || params.has("code")))
    ? "pkce"
    : "implicit";
}
