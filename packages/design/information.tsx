import type { ReactNode } from "react";
import { ScholariumLogo } from "./brand/logo";

export const email = "hello@scholarium.app";
const write = (subject: string) =>
  "mailto:" + email + "?subject=" + encodeURIComponent(subject);
type Section = [heading: string, text: string];
type Entry = {
  name: string;
  title: string;
  intro: string;
  sections: Section[];
};
export const information = {
  changelog: {
    name: "Changelog",
    title: "What’s new.",
    intro: "Changes to Scholarium’s research workspace.",
    sections: [["Version 1.0.1", "The reader checks licensed PMC archive copies and alternate abstract metadata. Settings now shows verified ORCID identities and lets you recheck username changes. Trending filters align on desktop and stack on small screens."], ["Version 1.0", "The inaugural release brings together literature discovery, personal libraries, research projects, PDF reading and annotation, citation exports, knowledge graphs, publication comparison, Zotero integration, personalized workspaces, account profiles and backup tools."]]
  },
  about: {
    name: "About",
    title: "A home for scientific curiosity.",
    intro:
      "Scholarium is an independent academic project for people who read scientific papers and want somewhere to keep thinking about them.",
    sections: [
      [
        "Start with a question",
        "Search across PubMed, OpenAlex and Crossref. Follow a reference back to the original publication, check its context, and decide what deserves a closer read.",
      ],
      [
        "Keep the thread",
        "A paper rarely answers everything on the first reading. Save it to a collection, mark a passage, or return to the page where you stopped. Your notes stay connected to the work that prompted them.",
      ],
      [
        "Work together",
        "Share a reference with a connection or invite a collaborator into a project. Scholarium is free to use and carries no advertising.",
      ],
    ],
  },
  privacy: {
    name: "Privacy",
    title: "Privacy notice",
    intro:
      "Your research library can reveal what you are studying long before you publish. Here is how Scholarium handles that information and where you can exercise control.",
    sections: [
      [
        "Account and workspace data",
        "Supabase provides authentication, database and storage services. Your account email, profile, preferences, saved references, notes and annotations support your workspace. Database permissions govern access to personal and shared records.",
      ],
      [
        "Discovery and integrations",
        "Scientific metadata providers receive search terms or publication identifiers. To retrieve an accessible PDF, the server requests a copy from its source and sends it to your reader. A PDF imported from your device is read locally. Connecting Zotero lets Scholarium use an encrypted integration key to carry out library actions you request.",
      ],
      [
        "History and sharing",
        "Reading history and behavioral personalization are off by default. You can change these settings and profile discoverability in the workspace. Sharing a paper or joining a project makes the selected material available to the people authorized to see it.",
      ],
      [
        "Export, deletion and retention",
        "Use account settings to export your data or request permanent account deletion. Copies already saved to an external service are managed there. Hosting providers may keep operational logs, and earlier database backups may retain records until those backups expire.",
      ],
      [
        "About this notice",
        "This pre-release notice describes the current application. Operator details, deployment region, processor arrangements and the retention schedule still require confirmation before public launch. Contact us about access, correction or deletion.",
      ],
    ],
  },
  terms: {
    name: "Terms",
    title: "Terms of use",
    intro:
      "Scholarium helps you find, read and organize scientific work. These draft terms describe how to use the service and the material you find here.",
    sections: [
      [
        "Reading scientific work",
        "Check claims against the original publication, its methods, and any corrections or retractions. Metadata and discovery rankings serve research and education. Seek qualified advice for clinical decisions.",
      ],
      [
        "Access and attribution",
        "Follow the license and access terms of the publisher, repository or institution providing a work. An institutional affiliation alone does not confer access. Upload or share material only when you have permission, and credit its source.",
      ],
      [
        "Working with others",
        "Respect collaborators’ privacy and project permissions. Keep account credentials private. Harassment, spam and infringement have no place in a shared research space.",
      ],
      [
        "External services",
        "Publishers, scholarly indexes and connected services set their own terms and availability. A link or indexed record implies no endorsement. Operator information and legal review are pending before public release.",
      ],
    ],
  },
  contact: {
    name: "Contact",
    title: "Get in touch.",
    intro:
      "Questions about Scholarium, a paper that won’t open, or an idea from your own research workflow? Write to us.",
    sections: [
      [
        "Product feedback",
        "Tell us which part of your workflow you were working on and what you hoped to do.",
      ],
      [
        "Report a problem",
        "Include the page, your browser or device, and what happened. A DOI is helpful for reader issues. Leave passwords, recovery links, integration keys and private notes out of your message.",
      ],
      [
        "Privacy and access",
        "For a privacy request or an accessibility barrier, describe the action you need help with. You can also export your data directly from account settings.",
      ],
    ],
  },
  accessibility: {
    name: "Accessibility",
    title: "Accessibility at Scholarium",
    intro:
      "A literature workspace should support different ways of navigating, reading and taking notes. Our web accessibility target is WCAG 2.2 Level AA.",
    sections: [
      [
        "Keyboard navigation",
        "Use the skip link to move past navigation. Tab and Shift+Tab move between controls. In the workspace, Ctrl+K or Command+K opens quick search.",
      ],
      [
        "Reading preferences",
        "Choose light, dark, sepia or system appearance in Settings. The PDF reader has its own zoom controls. Text search requires a text layer in the source PDF.",
      ],
      [
        "Access barriers",
        "Documents supplied by publishers vary in structure and accessibility. Cross-device and assistive-technology testing is ongoing. If something blocks your work, tell us the page, the task, and any assistive technology you would like us to test.",
      ],
    ],
  },
  account: {
    name: "Manage account",
    title: "Your account",
    intro: "Manage your personal profile, sign-in and research data.",
    sections: [],
  },
  features: {
    name: "Features",
    title: "Tools for thoughtful research.",
    intro:
      "Discover publications, read accessible full text and organize your private library.",
    sections: [
      [
        "From reading to collaboration",
        "Annotate a paper, build a bibliography or share selected work through project permissions. Available full text depends on the source and its license.",
      ],
    ],
  },
} satisfies Record<string, Entry>;
export type InfoPage = keyof typeof information;
export const publicPages = Object.keys(information) as InfoPage[];
export function isInfoPage(page: string): page is InfoPage {
  return Object.hasOwn(information, page);
}

export function InformationPage({
  page,
  workspace,
  support, standaloneFooter=true,
  children,
}: {
  page: InfoPage;
  workspace: string;
  support?: string | null; standaloneFooter?: boolean;
  children?: ReactNode;
}) {
  const content: Entry = information[page];
  return (
    <div className="folio">
      <header className="folio-head">
        <a href="/" aria-label="Scholarium home">
          <ScholariumLogo />
        </a>
        <a href={workspace}>
          Open Scholarium <span aria-hidden="true">↗</span>
        </a>
      </header>
      <main id="main" className="folio-main">
        <nav className="folio-index" aria-label="Scholarium information">
          {publicPages
            .filter((key) => key !== "features")
            .map((key) => (
              <a
                key={key}
                aria-current={page === key ? "page" : undefined}
                href={"/" + key}
              >
                {information[key].name}
              </a>
            ))}
        </nav>
        <article className="folio-article">
          <header>
            <h1>{content.title}</h1>
            <p className="folio-intro">{content.intro}</p>
          </header>
          {page === "contact" && (
            <div className="folio-letter">
              <a href={"mailto:" + email}>
                {email} <span aria-hidden="true">↗</span>
              </a>
            </div>
          )}
          {children ??
            (page === "account" && (
              <div className="folio-actions">
                {[
                  [
                    "Profile and privacy",
                    "Review your profile, interests and sharing preferences.",
                    "/settings#profile",
                  ],
                  [
                    "Account and data",
                    "Export your account records or manage permanent deletion.",
                    "/settings#account-data",
                  ],
                  [
                    "Recover your password",
                    "Request a recovery email for your sign-in address.",
                    "/auth?mode=reset",
                  ],
                ].map(([title, detail, href]) => (
                  <a key={href} href={href}>
                    <strong>{title}</strong>
                    <span>{detail}</span>
                    <b aria-hidden="true">↗</b>
                  </a>
                ))}
              </div>
            ))}
          {content.sections.map(([title, body]) => (
            <section key={title} className="folio-section">
              <h2>{title}</h2>
              <p>{body}</p>
            </section>
          ))}
          {page === "about" && support && (
            <a className="folio-link" href={support}>
              Support Scholarium ↗
            </a>
          )}
          {page === "privacy" && (
            <a className="folio-link" href="/account">
              Manage your account →
            </a>
          )}
          {page === "accessibility" && (
            <a className="folio-link" href={write("Accessibility feedback")}>
              Report an accessibility barrier ↗
            </a>
          )}
          {page === "terms" && (
            <a className="folio-link" href={write("Terms of use")}>
              Ask about these terms ↗
            </a>
          )}
        </article>
      </main>
      {standaloneFooter && <footer className="folio-foot">
        <a href="/">Scholarium</a>
        <a href={"mailto:" + email}>{email}</a>
      </footer>}
    </div>
  );
}
