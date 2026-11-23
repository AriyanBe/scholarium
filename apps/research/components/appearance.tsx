"use client";
import { useEffect, useState } from "react";
import { parseTheme, themeKey, themes } from "../lib/theme";

export function ThemeSelect() {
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
    window.addEventListener("researcher:theme", refresh);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener("researcher:theme", refresh);
    };
  }, []);
  return (
    <label className="theme-select">
      Theme
      <select
        value={theme}
        onChange={(event) => {
          const next = parseTheme(event.target.value);
          setTheme(next);
          document.documentElement.dataset.theme = next;
          window.dispatchEvent(new Event("researcher:theme"));
          try {
            localStorage.setItem(themeKey, next);
          } catch {
            /* preference applies for this page */
          }
        }}
      >
        {themes.map((name) => (
          <option key={name} value={name}>
            {name[0]!.toUpperCase() + name.slice(1)}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Appearance() {
  return (
    <section className="form-section">
      <h2>Appearance</h2>
      <ThemeSelect />
      <p className="muted">
        This preference is saved on this browser. PDF pages keep their original
        colors.
      </p>
    </section>
  );
}
