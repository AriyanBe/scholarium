import type { Metadata } from "next";
import { SessionProvider } from "../components/session";
import "./globals.css";
export const metadata: Metadata = {
  title: {
    default: "Researcher — Your research space",
    template: "%s · Researcher",
  },
  description: "Your private home for scientific discovery.",
  robots: { index: false, follow: false },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <SessionProvider>{children}</SessionProvider>
      </body>
    </html>
  );
}
