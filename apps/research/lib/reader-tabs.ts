export type PaperTab = { ref: string; title: string };
export type ReaderTabs = { open: PaperTab[]; closed: PaperTab[] };
export const emptyTabs: ReaderTabs = { open: [], closed: [] };

export function updateTabs(
  state: ReaderTabs,
  tab: PaperTab,
  action: "open" | "close",
): ReaderTabs {
  const filtered = state.open.filter((item) => item.ref !== tab.ref);
  const closed = state.closed.filter((item) => item.ref !== tab.ref);
  if (action === "close")
    return { open: filtered, closed: [tab, ...closed].slice(0, 12) };
  return {
    open: state.open.some((item) => item.ref === tab.ref)
      ? state.open.map((item) =>
          item.ref === tab.ref
            ? { ...item, title: tab.title || item.title }
            : item,
        )
      : [...filtered, tab].slice(-12),
    closed,
  };
}
export function paperHref(ref: string) {
  return "/reader?" + new URLSearchParams({ ref });
}
