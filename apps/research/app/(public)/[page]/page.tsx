import Link from "next/link";
import { donationLink } from "../../../../../packages/shared-types/src/donations";
import { notFound } from "next/navigation";
const pages: Record<string, { title: string; body: string[] }> = {
  features: { title: "Tools for thoughtful research.", body: ["Discover original publications, read accessible full text and PDFs, organize a private library, and collaborate through explicit project permissions.", "No paid AI subscription is required. Access depends on each original source and its license."] },
  about: {
    title: "A home for scientific curiosity.",
    body: [
      "Researcher is an independent personal academic software project for curious people, students, and scientists. It brings scientific discovery, reading, and private reference organization into one place. It is free to use, without subscriptions or advertising.",
      "Our principle is simple: discovery belongs to everyone. Original sources, clear access rights, and your privacy shape the product.",
    ],
  },
  privacy: {
    title: "Privacy, by design.",
    body: [
      "Pre-release privacy notice — this document must be reviewed and completed with the operator’s legal name, contact address, retention schedule, and deployment region before public launch.",
      "The application stores account information, preferences, saved references, and private research organization data in Supabase. Search requests are sent to scientific metadata providers. Connected services receive only the information needed for the action you initiate.",
      "Reading history and behavioral personalization are off by default. Private libraries are protected by database authorization. Integration keys are encrypted on the server. Authorized PDFs remain on your device.",
      "You can request a JSON export and delete your account through account management. Deletion removes application records; previously created references in external services remain under your control. Backup retention and processor agreements require deployment-specific disclosure.",
      "This showcase uses no advertising trackers. Hosting providers may retain operational request logs. Do not submit sensitive data to an unconfigured development deployment.",
    ],
  },
  terms: {
    title: "Terms of use.",
    body: [
      "Pre-release draft — legal review and operator information are required before public distribution.",
      "Research metadata is provided for discovery and education. It does not establish the validity of scientific claims and is not medical advice. Consult the original work, including corrections and retractions.",
      "You remain responsible for compliance with publisher, institutional, and repository licenses. An affiliation does not grant access to a publication. Do not upload or share content without authorization.",
      "Third-party services have their own terms, availability, and limits. Researcher is not endorsed by publishers or institutions. Do not use private connections for harassment, spam, or infringement.",
    ],
  },
  contact: {
    title: "Get in touch.",
    body: [
      "Researcher is in development. A public support channel has not yet been configured.",
      "For a local or private deployment, contact the person who provided your installation. The release checklist requires a verified support address before public distribution.",
    ],
  },
  accessibility: {
    title: "Built for more people.",
    body: [
      "Our accessibility target is WCAG 2.2 AA for the website, with VoiceOver, Dynamic Type, reduced motion, and native controls on iOS.",
      "This site supports keyboard navigation, visible focus, system color preferences, and reduced motion. Device testing and a formal accessibility audit remain release requirements.",
    ],
  },
};
export function generateStaticParams() {
  return Object.keys(pages).map((page) => ({ page }));
}
export default async function Page({
  params,
}: {
  params: Promise<{ page: string }>;
}) {
  const { page } = await params;
  const content = pages[page];
  if (!content) notFound();
  const support = page === "about" ? donationLink(process.env.DONATION_URL) : undefined;
  return (
    <main className="document" id="main">
      <Link href="/">← Researcher</Link>
      <h1>{content.title}</h1>
      {content.body.map((p) => (
        <p key={p}>{p}</p>
      ))}
      {support && <p><a href={support} rel="noopener noreferrer">Support this independent project (optional)</a>. Researcher stays free; donations do not unlock features.</p>}
    </main>
  );
}
