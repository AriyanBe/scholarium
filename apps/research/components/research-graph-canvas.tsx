"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { graphPoints } from "../lib/intelligence";
import type {
  GraphNode,
  GraphView,
} from "../../../packages/shared-types/src/intelligence";

type Camera = { x: number; y: number; scale: number };
const initial: Camera = { x: 0, y: 0, scale: 1 };

export function ResearchGraphCanvas({
  view,
  selected,
  path,
  onSelect,
  onOpen,
}: {
  view: GraphView;
  selected: string;
  path: string[];
  onSelect(id: string): void;
  onOpen(node: GraphNode): void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{
    id: number;
    x: number;
    y: number;
    moved: boolean;
  } | null>(null);
  const points = useMemo(
    () => graphPoints(view.nodes, view.root),
    [view.nodes, view.root],
  );
  const [camera, setCamera] = useState<Camera>(initial);
  function zoom(multiplier: number) {
    setCamera((previous) => ({
      ...previous,
      scale: Math.max(0.35, Math.min(3, previous.scale * multiplier)),
    }));
  }
  useEffect(() => {
    const element = canvas.current;
    const ctx = element?.getContext("2d");
    if (!element || !ctx) return;
    function draw() {
      if (!element || !ctx) return;
      const { width, height } = element.getBoundingClientRect();
      if (!width || !height) return;
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      element.width = Math.ceil(width * ratio);
      element.height = Math.ceil(height * ratio);
      const theme = getComputedStyle(element);
      const color = (name: string) => theme.getPropertyValue(name).trim();
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.translate(width / 2 + camera.x, height / 2 + camera.y);
      ctx.scale(camera.scale, camera.scale);
      for (const edge of view.edges) {
        const from = points.get(edge.from);
        const to = points.get(edge.to);
        if (!from || !to) continue;
        const index = path.indexOf(edge.from);
        const highlighted =
          edge.kind === "cites" && index >= 0 && path[index + 1] === edge.to;
        ctx.strokeStyle = color(
          highlighted
            ? "--rs-accent"
            : edge.kind === "cites"
              ? "--rs-muted"
              : "--rs-line",
        );
        ctx.lineWidth = (highlighted ? 3 : 1) / camera.scale;
        ctx.setLineDash(edge.kind === "related" ? [5, 4] : []);
        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(to.x, to.y);
        if (edge.kind === "cites") {
          const theta = Math.atan2(to.y - from.y, to.x - from.x);
          const end = {
            x: to.x - Math.cos(theta) * 11,
            y: to.y - Math.sin(theta) * 11,
          };
          ctx.moveTo(
            end.x - Math.cos(theta - 0.45) * 7,
            end.y - Math.sin(theta - 0.45) * 7,
          );
          ctx.lineTo(end.x, end.y);
          ctx.lineTo(
            end.x - Math.cos(theta + 0.45) * 7,
            end.y - Math.sin(theta + 0.45) * 7,
          );
        }
        ctx.stroke();
      }
      ctx.setLineDash([]);
      for (const node of view.nodes) {
        const point = points.get(node.id);
        if (!point) continue;
        const active = selected === node.id || path.includes(node.id);
        ctx.fillStyle = color(active ? "--rs-accent" : "--rs-tint");
        ctx.strokeStyle = color("--rs-accent");
        ctx.lineWidth = (active ? 2 : 1) / camera.scale;
        ctx.beginPath();
        if (node.kind === "topic" || node.kind === "group")
          ctx.rect(point.x - 8, point.y - 8, 16, 16);
        else
          ctx.arc(
            point.x,
            point.y,
            node.kind === "paper" ? 9 : 6,
            0,
            2 * Math.PI,
          );
        ctx.fill();
        ctx.stroke();
        if (active || node.id === view.root || view.nodes.length <= 16) {
          ctx.font = "12px " + color("--rs-sans");
          ctx.textAlign = "center";
          ctx.fillStyle = color("--rs-ink");
          const title =
            node.label.length > 23 ? node.label.slice(0, 22) + "…" : node.label;
          ctx.fillText(title, point.x, point.y + 24);
        }
      }
    }
    const observer = new ResizeObserver(draw);
    observer.observe(element);
    const scheme = window.matchMedia("(prefers-color-scheme: dark)");
    scheme.addEventListener("change", draw);
    window.addEventListener("scholarium:theme", draw);
    draw();
    return () => {
      observer.disconnect();
      scheme.removeEventListener("change", draw);
      window.removeEventListener("scholarium:theme", draw);
    };
  }, [view, points, selected, path, camera]);

  function hit(event: { clientX: number; clientY: number }) {
    const bounds = canvas.current?.getBoundingClientRect();
    if (!bounds) return null;
    const x =
      (event.clientX - bounds.left - bounds.width / 2 - camera.x) /
      camera.scale;
    const y =
      (event.clientY - bounds.top - bounds.height / 2 - camera.y) /
      camera.scale;
    return (
      view.nodes.find(({ id }) => {
        const point = points.get(id);
        return (
          point &&
          Math.hypot(point.x - x, point.y - y) < 12 / Math.min(1, camera.scale)
        );
      }) ?? null
    );
  }
  return (
    <section className="graph-display" aria-label="Graph visualization">
      <div className="button-row graph-camera">
        <button type="button" onClick={() => zoom(1.25)}>
          Zoom in
        </button>
        <button type="button" onClick={() => zoom(0.8)}>
          Zoom out
        </button>
        <button type="button" onClick={() => setCamera(initial)}>
          Reset view
        </button>
      </div>
      <canvas
        ref={canvas}
        aria-hidden="true"
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = {
            id: event.pointerId,
            x: event.clientX,
            y: event.clientY,
            moved: false,
          };
        }}
        onPointerMove={(event) => {
          const last = drag.current;
          if (!last || last.id !== event.pointerId) return;
          const x = event.clientX - last.x;
          const y = event.clientY - last.y;
          if (!last.moved && Math.hypot(x, y) < 4) return;
          drag.current = {
            id: last.id,
            x: event.clientX,
            y: event.clientY,
            moved: true,
          };
          setCamera((previous) => ({
            ...previous,
            x: previous.x + x,
            y: previous.y + y,
          }));
        }}
        onPointerCancel={() => {
          drag.current = null;
        }}
        onPointerUp={(event) => {
          const last = drag.current;
          drag.current = null;
          if (last?.id !== event.pointerId || last.moved) return;
          const found = hit(event);
          if (found) onSelect(found.id);
        }}
        onDoubleClick={(event) => {
          const found = hit(event);
          if (found?.kind === "paper") onOpen(found);
        }}
      />
      <p className="muted">
        Drag to pan. Dashed lines show similarity, and arrows show citation
        direction. Use the node list to explore with a keyboard.
      </p>
    </section>
  );
}
