"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Compass,
  Search,
  Library,
  Users,
  Settings,
  BookOpen,
  Newspaper,
  PanelLeftClose,
  PanelLeftOpen,
  LogOut,
} from "lucide-react";
import { useState } from "react";
import { database } from "../lib/client";
import { useUser } from "./session";
const links = [
  ["/", "Discover", Compass],
  ["/search", "Search", Search],
  ["/library", "Library", Library],
  ["/following", "Following", BookOpen],
  ["/news", "Science news", Newspaper],
  ["/connections", "Connections", Users],
  ["/settings", "Settings", Settings],
] as const;
export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname(),
    user = useUser();
  const [open, setOpen] = useState(false),
    [error, setError] = useState("");
  return (
    <div className="app-layout">
      <a href="#main" className="skip">
        Skip to content
      </a>
      <header className="mobile-header">
        <Link href="/" className="brand">
          r <span>Researcher</span>
        </Link>
        <button
          aria-label={open ? "Close navigation" : "Open navigation"}
          onClick={() => setOpen(!open)}
        >
          {open ? <PanelLeftClose size={20} /> : <PanelLeftOpen size={20} />}
        </button>
      </header>
      <aside className={"sidebar " + (open ? "expanded" : "")}>
        <Link href="/" className="brand">
          r <span>Researcher</span>
        </Link>
        <p className="eyebrow">YOUR RESEARCH SPACE</p>
        <nav aria-label="Research navigation">
          {links.map(([href, label, Icon]) => (
            <Link
              key={href}
              href={href}
              onClick={() => setOpen(false)}
              className={path === href ? "active" : ""}
              aria-current={path === href ? "page" : undefined}
            >
              <Icon size={18} />
              {label}
            </Link>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <p>
            Discovery belongs
            <br />
            <em>to everyone.</em>
          </p>
          <Link className="account-label" href="/settings">
            <span className="avatar">
              {(user.email ?? "R").charAt(0).toUpperCase()}
            </span>
            <span>{user.email ?? "Your account"}</span>
          </Link>
          <button
            className="quiet"
            onClick={async () => {
              const { error } = await database().auth.signOut();
              if (error) setError(error.message);
              else {
                sessionStorage.clear();
                location.assign("/auth");
              }
            }}
          >
            <LogOut size={15} /> Sign out
          </button>
          {error && <p role="alert">{error}</p>}
        </div>
      </aside>
      <div className="workspace">
        <div className="topbar">
          <span>A little curiosity. An entire world.</span>
          <span>PRIVATE BY DEFAULT</span>
        </div>
        <main id="main" className="main-content">
          {children}
        </main>
        <footer className="app-footer">
          Researcher <span>Original sources. Independent thinking.</span>
        </footer>
      </div>
    </div>
  );
}
