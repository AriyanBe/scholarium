export const publicOrigin = "https://www.scholarium.app";

export function publicMetadata(page: string, title: string, description: string) {
  const url = publicOrigin + "/" + page;
  return {
    title, description,
    alternates: { canonical: url },
    openGraph: {
      url, title, description, siteName: "Scholarium", type: "website" as const,
      images: [{ url: publicOrigin + "/brand/scholarium-social.png", width: 1200, height: 630, alt: "Scholarium" }],
    },
  };
}
