import Link from "next/link";
import "./site-footer.css";
const pages = [
  ["About", "/about"],
  ["Changelog", "/changelog"],
  ["Send feedback", "mailto:hello@scholarium.app?subject=Scholarium%20feedback"],
  ["Contact", "/contact"],
  ["Privacy Policy", "/privacy"],
  ["Terms of Service", "/terms"],
  ["Accessibility", "/accessibility"],
  ["Manage account", "/account"],
] as const;
export function SiteFooter() {
  return (
    <footer className="site-footer">
      <Link className="foot-brand" href="/">
        Scholarium
      </Link>
      <nav aria-label="Site information">
        {pages.map(([title, href]) => (
          <Link key={href} href={href}>
            {title}
          </Link>
        ))}
      </nav>
      <p>Original sources. Independent thinking.</p>
      <small>
        © {new Date().getFullYear()} Scholarium. Independent and free to use.
      </small>
    </footer>
  );
}
