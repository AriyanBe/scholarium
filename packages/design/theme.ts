export const themes = ["system", "light", "dark", "sepia"] as const;
export type Theme = (typeof themes)[number];
export const themeKey = "researcher:theme";
export function parseTheme(value: unknown): Theme {
  return themes.find((theme) => theme === value) ?? "system";
}
export const themeInitializer = `try {
  const theme = localStorage.getItem(${JSON.stringify(themeKey)});
  document.documentElement.dataset.theme = ${JSON.stringify(themes)}.includes(theme) ? theme : 'system';
} catch { document.documentElement.dataset.theme = 'system'; }`;
