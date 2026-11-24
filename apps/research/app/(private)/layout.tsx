import { SiteFooter } from "../../components/site-footer";
import type { Metadata } from "next";
import { SessionProvider } from "../../components/session";
import "../globals.css";
import { themeInitializer } from "../../lib/theme";
import { sidebarInitializer } from "../../lib/sidebar";
export const metadata: Metadata = {
  applicationName: "Scholarium",
  appleWebApp: { title: "Scholarium" },
  title: {
    default: "Scholarium — Your research space",
    template: "%s · Scholarium",
  },
  description: "Your private home for scientific discovery.",
  robots: { index: false, follow: false },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitializer }} />
        <script dangerouslySetInnerHTML={{ __html: sidebarInitializer }} />
      </head>
      <body>
        <SessionProvider>{children}</SessionProvider>
        <SiteFooter/>
      </body>
    </html>
  );
}
