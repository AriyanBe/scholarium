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

export function authFlow(path: string, search: string) {
  return path === "/auth/provider" || (path === "/auth/callback" && new URLSearchParams(search).get("oauth") === "1") ? "pkce" : "implicit";
}
