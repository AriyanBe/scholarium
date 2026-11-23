export const sidebarKey = "researcher:sidebar";
export const sidebarChanged = "researcher:sidebar-changed";

export function sidebarPreference(value: unknown) {
  return value === "collapsed" ? "collapsed" : "expanded";
}

export const sidebarInitializer = `try {
  if (localStorage.getItem(${JSON.stringify(sidebarKey)}) === 'collapsed')
    document.documentElement.dataset.sidebar = 'collapsed';
} catch {}`;
