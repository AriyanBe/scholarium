import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "Researcher — Discovery belongs to everyone.",
  description:
    "Your world of research. In one place. A personal scientific workspace on the web.",
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_SITE_URL ?? "https://researcher.example",
  ),
  openGraph: {
    title: "Researcher",
    description: "Discovery belongs to everyone.",
    type: "website",
  },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a className="skip" href="#main">
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}
