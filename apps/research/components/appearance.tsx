"use client";
import { useEffect, useState } from "react";
import { parseTheme, themeKey, type Theme } from "../lib/theme";

import { BookOpen, Moon, Sun } from "lucide-react";

const options = [
  ["dark", Moon],
  ["light", Sun],
  ["sepia", BookOpen],
] as const;
export function ThemeSelect({ settings = false }: { settings?: boolean }) {
  const [theme, setTheme] = useState(parseTheme(null));
  useEffect(() => {
    setTheme(parseTheme(document.documentElement.dataset.theme));
    const sync = (event: StorageEvent) => {
      if (event.key !== themeKey) return;
      const next = parseTheme(event.newValue);
      document.documentElement.dataset.theme = next;
      setTheme(next);
    };
    const refresh = () =>
      setTheme(parseTheme(document.documentElement.dataset.theme));
    window.addEventListener("storage", sync);
    window.addEventListener("scholarium:theme", refresh);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener("scholarium:theme", refresh);
    };
  }, []);
  function select(next: Theme) {
    setTheme(next);
    document.documentElement.dataset.theme = next;
    window.dispatchEvent(new Event("scholarium:theme"));
    try {
      localStorage.setItem(themeKey, next);
    } catch {
      /* applies for this page */
    }
  }
  return (
    <div className="appearance-controls" role="group" aria-label="Appearance">
      {options.map(([name, Icon]) => (
        <button
          key={name}
          type="button"
          className="theme-swatch"
          data-swatch={name}
          title={name[0].toUpperCase() + name.slice(1) + " theme"}
          aria-label={name + " theme"}
          aria-pressed={theme === name}
          onClick={() => select(name)}
        >
          <Icon size={16} aria-hidden />
        </button>
      ))}
      {settings && (
        <button
          type="button"
          className="quiet"
          aria-pressed={theme === "system"}
          onClick={() => select("system")}
        >
          {theme === "system"
            ? "Following system appearance"
            : "Use system appearance"}
        </button>
      )}
    </div>
  );
}

export function Appearance() {
  return (
    <section className="form-section">
      <h2>Appearance</h2>
      <ThemeSelect settings />
      <p className="muted">
        This preference is saved on this browser. PDF pages keep their original
        colors.
      </p>
    </section>
  );
}
