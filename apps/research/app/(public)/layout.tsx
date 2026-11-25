import { SiteFooter } from "../../components/site-footer";
import { themeInitializer } from "../../../../packages/design/theme";
import type { Metadata } from "next";
import "./public.css";
import "../../../../packages/design/information.css";
export const metadata: Metadata = {
  applicationName: "Scholarium",
  appleWebApp: { title: "Scholarium" },
  title: "Scholarium — Discovery belongs to everyone.",
  description:
    "Your world of research. In one place. A personal scientific workspace on the web.",
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_SITE_URL ?? "https://scholarium.app",
  ),
  alternates: { canonical: "https://scholarium.app/" },
  openGraph: {
    siteName: "Scholarium",
    images: [{ url: "/brand/scholarium-social.png", width: 1200, height: 630, alt: "Scholarium" }],
    title: "Scholarium",
    description: "Discovery belongs to everyone.",
    type: "website",
  },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeInitializer }}/></head>
      <body>
        <a className="skip" href="#main">
          Skip to content
        </a>
        {children}
        <SiteFooter/>
      </body>
    </html>
  );
}
