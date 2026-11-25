import { publicMetadata, publicOrigin } from "../../../../packages/design/public-seo";
import { SiteFooter } from "../../components/site-footer";
import { themeInitializer } from "../../../../packages/design/theme";
import type { Metadata } from "next";
import "./public.css";
import "../../../../packages/design/information.css";
export const metadata: Metadata = {
  applicationName: "Scholarium",
  appleWebApp: { title: "Scholarium" },
  metadataBase: new URL(publicOrigin),
  ...publicMetadata("", "Scholarium — Discovery belongs to everyone.", "Your world of research. In one place. A personal scientific workspace on the web."),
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
