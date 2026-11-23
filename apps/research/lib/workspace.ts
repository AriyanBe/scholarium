import {
  workspaceWidgets,
  type WorkspaceWidget,
} from "../../../packages/shared-types/src/workspace";

export const widgetOrder = Object.keys(workspaceWidgets) as WorkspaceWidget[];
export type DashboardLayout = {
  order: WorkspaceWidget[];
  hidden: WorkspaceWidget[];
};
export const initialLayout: DashboardLayout = {
  order: widgetOrder,
  hidden: [],
};

export function readLayout(value: unknown): DashboardLayout {
  const record = value as Partial<DashboardLayout> | null;
  const valid = (items: unknown) =>
    Array.isArray(items)
      ? items.filter((item): item is WorkspaceWidget =>
          widgetOrder.includes(item),
        )
      : [];
  return {
    order: [...new Set([...valid(record?.order), ...widgetOrder])],
    hidden: [...new Set(valid(record?.hidden))],
  };
}

export function moveWidget(
  layout: DashboardLayout,
  key: WorkspaceWidget,
  offset: -1 | 1,
): DashboardLayout {
  const order = [...layout.order];
  const index = order.indexOf(key);
  const target = index + offset;
  if (index < 0 || target < 0 || target >= order.length) return layout;
  [order[index], order[target]] = [order[target]!, order[index]!];
  return { ...layout, order };
}

export function commandIndex(index: number, count: number, direction: -1 | 1) {
  return count ? (index + direction + count) % count : 0;
}
