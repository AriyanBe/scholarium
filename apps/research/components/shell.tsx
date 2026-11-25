"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Compass,
  House,
  Search,
  Library,
  Users,
  Settings,
  BookOpen,
  Newspaper,
  PanelLeftClose,
  PanelLeftOpen,
  LogOut,
  Bell,
  FolderKanban,
  TrendingUp,
  X,
} from "lucide-react";
import {
  Suspense,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { PaperTabs } from "./paper-tabs";
import { useUnread } from "./notification-inbox";
import { ThemeSelect } from "./appearance";
import { signOutOfWorkspace, useOwnProfile } from "./session";
import {
  accountDisplayName,
  accountUsername,
} from "../../../packages/shared-types/src/onboarding";
import { sidebarChanged, sidebarKey, sidebarPreference } from "../lib/sidebar";
import { Portrait } from "./portrait";
import { Brand } from "./brand";
import { CommandPalette } from "./command-palette";
const primary = [
  ["/workspace", "Workspace", House],
  ["/discover", "Discover", Compass],
  ["/search", "Search", Search],
  ["/trending", "Trending", TrendingUp],
  ["/library", "Library", Library],
] as const;
const secondary = [
  ["/projects", "Projects", FolderKanban],
  ["/reading", "Reading activity", BookOpen],
  ["/following", "Following", BookOpen],
  ["/notifications", "Notifications", Bell],
  ["/news", "Science news", Newspaper],
  ["/connections", "Connections", Users],
  ["/settings", "Settings", Settings],
] as const;
function subscribeSidebar(refresh: () => void) {
  function sync(event: StorageEvent) {
    if (event.key !== sidebarKey) return;
    document.documentElement.dataset.sidebar = sidebarPreference(
      event.newValue,
    );
    refresh();
  }
  window.addEventListener("storage", sync);
  window.addEventListener(sidebarChanged, refresh);
  return () => {
    window.removeEventListener("storage", sync);
    window.removeEventListener(sidebarChanged, refresh);
  };
}

const getCollapsed = () =>
  document.documentElement.dataset.sidebar === "collapsed";
const serverCollapsed = () => false;

function SidebarContent({
  close,
  unread,
}: {
  close?: () => void;
  unread: number;
}) {
  const path = usePathname(),
    { user, profile } = useOwnProfile();
  const [error, setError] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  const name = accountDisplayName(
    profile.displayName,
    profile.username || accountUsername(user.id),
  );
  return (
    <>
      <nav aria-label="Research navigation">
        {[primary, secondary].map((group) => (
          <div className="sidebar-group" key={group[0][0]}>
            {group.map(([href, label, Icon]) => (
              <Link
                key={href}
                href={href}
                onClick={close}
                title={label}
                aria-label={
                  label === "Notifications" && unread
                    ? `Notifications, ${unread} unread`
                    : label
                }
                className={path === href ? "active" : ""}
                aria-current={path === href ? "page" : undefined}
              >
                <Icon size={18} aria-hidden />
                <span className="rail-label">{label}</span>
                {href === "/notifications" && unread > 0 && (
                  <span className="pill" aria-label={`${unread} unread`}>
                    {unread > 99 ? "99+" : unread}
                  </span>
                )}
              </Link>
            ))}
          </div>
        ))}
      </nav>
      <div className="sidebar-bottom">
        <p className="rail-label">
          Discovery belongs
          <br />
          <span className="editorial-accent">to everyone.</span>
        </p>
        <div className="sidebar-theme">
          <ThemeSelect />
        </div>
        <Link
          className="account-label"
          href="/settings"
          onClick={close}
          title={name}
          aria-label={`Account settings for ${name}`}
        >
          <Portrait value={user.app_metadata?.scientist_avatar} name={name} />
          <span className="rail-label">{name}</span>
        </Link>
        <button
          className="quiet"
          type="button"
          title="Sign out"
          aria-label="Sign out"
          disabled={signingOut}
          onClick={async () => {
            setSigningOut(true);
            setError("");
            try {
              await signOutOfWorkspace();
            } catch {
              setError("Sign-out failed. Please try again.");
              setSigningOut(false);
            }
          }}
        >
          <LogOut size={15} aria-hidden />{" "}
          <span className="rail-label">Sign out</span>
        </button>
        {error && <p role="alert">{error}</p>}
      </div>
    </>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  const { user } = useOwnProfile();
  const unread = useUnread(user.id);
  const [open, setOpen] = useState(false);
  const drawer = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const collapsed = useSyncExternalStore(
    subscribeSidebar,
    getCollapsed,
    serverCollapsed,
  );
  const closeDrawer = () => drawer.current?.close();
  useEffect(() => {
    const breakpoint = window.matchMedia("(max-width: 720px)");
    const closeOnDesktop = () => {
      if (!breakpoint.matches) drawer.current?.close();
    };
    breakpoint.addEventListener("change", closeOnDesktop);
    return () => breakpoint.removeEventListener("change", closeOnDesktop);
  }, []);
  return (
    <div className="app-layout">
      <a href="#main" className="skip">
        Skip to content
      </a>
      <header className="mobile-header">
        <Link href="/workspace" className="brand">
          <Brand />
        </Link>
        <button
          ref={trigger}
          type="button"
          aria-label="Open navigation"
          aria-expanded={open}
          aria-controls="mobile-navigation"
          onClick={() => {
            drawer.current?.showModal();
            setOpen(true);
          }}
        >
          <PanelLeftOpen size={20} aria-hidden />
        </button>
      </header>
      <dialog
        id="mobile-navigation"
        className="mobile-navigation"
        ref={drawer}
        aria-label="Research navigation"
        onClose={() => {
          setOpen(false);
          trigger.current?.focus();
        }}
      >
        <div className="drawer-header">
          <Link href="/workspace" className="brand" onClick={closeDrawer}>
            <Brand />
          </Link>
          <button
            type="button"
            aria-label="Close navigation"
            onClick={closeDrawer}
            autoFocus
          >
            <X size={20} aria-hidden />
          </button>
        </div>
        {open && <SidebarContent close={closeDrawer} unread={unread} />}
      </dialog>
      <aside className="sidebar desktop-sidebar" id="desktop-navigation">
        <div className="sidebar-header">
          <Link
            href="/workspace"
            className="brand sidebar-brand"
            aria-label="Scholarium home"
          >
            <span className="sidebar-wordmark">
              <Brand />
            </span>
            <span className="sidebar-mark">
              <Brand mark />
            </span>
          </Link>
          <button
            type="button"
            className="sidebar-toggle"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!collapsed}
            aria-controls="desktop-navigation"
            onClick={() => {
              const next = collapsed ? "expanded" : "collapsed";
              document.documentElement.dataset.sidebar = next;
              window.dispatchEvent(new Event(sidebarChanged));
              try {
                localStorage.setItem(sidebarKey, next);
              } catch {
                /* current page still updates */
              }
            }}
          >
            {collapsed ? (
              <PanelLeftOpen size={16} aria-hidden />
            ) : (
              <PanelLeftClose size={16} aria-hidden />
            )}
          </button>
        </div>
        <SidebarContent unread={unread} />
      </aside>
      <div className="workspace">
        <div className="topbar">
          <span>A little curiosity. An entire world.</span>
          <CommandPalette owner={user.id} />
        </div>
        <Suspense>
          <PaperTabs key={user.id} owner={user.id} />
        </Suspense>
        <main id="main" className="main-content">
          {children}
        </main>
        <footer className="app-footer">
          Scholarium <span>Original sources. Independent thinking.</span>
        </footer>
      </div>
    </div>
  );
}
