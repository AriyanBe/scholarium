export function donationLink(value: string | undefined): string | undefined {
  if (!value) return;
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    )
      return;
    if (
      url.hostname === "github.com" &&
      /^\/sponsors\/[a-z\d-]+\/?$/i.test(url.pathname)
    )
      return url.href;
    if (url.hostname === "ko-fi.com" && /^\/[a-z\d_]+\/?$/i.test(url.pathname))
      return url.href;
  } catch {
    /* Invalid donation configuration stays disabled. */
  }
}
