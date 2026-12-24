// Measures each device with its port names (and each bus by its head) before the layout: the browser lays out
// the text, so the size fits whatever the names, the font and the text size the browser is set to.
import { useLayoutEffect, useRef } from "react";
import type { Graph, Side } from "@/shared/drawing";
import type { Sizes } from "@/shared/grid";

/** What was measured: the px of 1rem, and the size of each device with its port names. */
export interface Metrics {
  rem: number;
  sizes: Sizes;
}
import { BODY_CLASS, BUS_CLASS, BusHead, DeviceBody, PortNames } from "./nodes";

const SIDES = ["top", "bottom", "left", "right"] as const;

/** The px of 1rem: the root font size, as the browser is set. */
function remPx(): number {
  return parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
}

export function SizeProbe({
  graph,
  sides,
  onMeasure,
}: {
  graph: Graph;
  sides: Map<string, Side>;
  onMeasure: (metrics: Metrics) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const report = useRef(onMeasure);
  useLayoutEffect(() => {
    report.current = onMeasure;
  });

  useLayoutEffect(() => {
    const measure = () => {
      const el = root.current;
      if (!el) return;
      const sizes: Sizes = {};
      for (const device of el.querySelectorAll<HTMLElement>("[data-probe]")) {
        const box = (part: string) => device.querySelector(`[data-part="${part}"]`)?.getBoundingClientRect();
        const body = box("body");
        const w = Math.max(body?.width ?? 0, box("top")?.width ?? 0, box("bottom")?.width ?? 0);
        const h = Math.max(body?.height ?? 0, box("left")?.height ?? 0, box("right")?.height ?? 0);
        sizes[device.dataset.probe!] = { width: Math.ceil(w), height: Math.ceil(h) };
      }
      report.current({ rem: remPx(), sizes });
    };
    measure();
    // The font is loaded from the bundle: measure again once it is in.
    let current = true;
    void document.fonts?.ready.then(() => current && measure());
    return () => {
      current = false;
    };
  }, [graph, sides]);

  return (
    <div ref={root} aria-hidden className="pointer-events-none invisible fixed top-0 left-0 overflow-hidden">
      {graph.nodes.map((n) => {
        // A bus is measured by its head: its line is stretched after it.
        if (n.kind === "segment") {
          return (
            <div key={n.key} data-probe={n.key} className="absolute">
              <div data-part="body" className={`w-max ${BUS_CLASS}`}>
                <BusHead label={n.label} detail={n.detail} />
              </div>
            </div>
          );
        }
        if (n.kind !== "device") return null;
        const on = (side: (typeof SIDES)[number]) =>
          n.ports.filter((p) => (sides.get(`${n.key}#${p}`) ?? "bottom") === side).map((p) => ({ name: p, label: n.portLabels[p] ?? p }));
        return (
          <div key={n.key} data-probe={n.key} className="absolute">
            <div data-part="body" className={`w-max ${BODY_CLASS}`}>
              <DeviceBody role={n.role} label={n.label} area={n.area} />
            </div>
            {SIDES.map((side) => (
              <div key={side} data-part={side} className={side === "top" || side === "bottom" ? "flex w-max" : "flex w-max flex-col"}>
                <PortNames side={side} ports={on(side)} />
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}
