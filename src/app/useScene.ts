// The view shown, drawn: plans it whenever the state changes, measures its devices
// with their ports on the planned sides, then places it. The previous scene is shown until the new
// one is ready; plans and places that are no longer current are dropped.
import { createElement, useEffect, useMemo, useState } from "react";
import { type Metrics, SizeProbe } from "@/diagram/SizeProbe";
import type { Plan, Scene } from "@/shared/scene";
import { looseOf, useSession } from "@/store/session";
import { useWorkspace } from "@/store/workspace";
import { coreAddresses } from "@/usecase/command/addresses";
import { NO_LOOSE, placeOf, planOf, remoteElk } from "@/usecase/scene";

export function useScene(onError: (message: string) => void) {
  const facts = useWorkspace((s) => s.facts);
  const views = useWorkspace((s) => s.views);
  const active = useSession((s) => s.activeView);
  const loose = useSession((s) => (s.activeView !== null ? looseOf(s, s.activeView) : NO_LOOSE));
  const view = views.find((v) => v.id === active);

  const [plan, setPlan] = useState<Plan | null>(null);
  useEffect(() => {
    if (!view) return;
    let current = true;
    planOf(remoteElk, coreAddresses, facts, view, loose).then(
      (p) => current && setPlan(p),
      (e: Error) => current && onError(e.message),
    );
    return () => {
      current = false;
    };
  }, [facts, view, loose, onError]);

  // Devices are measured with their port names on the planned sides, before they are placed.
  const sides = useMemo(() => new Map(Object.entries(plan?.sides ?? {})), [plan]);
  const [measured, setMeasured] = useState<{ plan: Plan; metrics: Metrics } | null>(null);
  const probe = plan
    ? createElement(SizeProbe, { graph: plan.graph, sides, onMeasure: (metrics: Metrics) => setMeasured({ plan, metrics }) })
    : null;

  const [scene, setScene] = useState<Scene | null>(null);
  useEffect(() => {
    if (!measured || measured.plan !== plan) return;
    let current = true;
    placeOf(remoteElk, measured.plan, measured.metrics.sizes, measured.metrics.rem).then(
      (s) => current && setScene(s),
      (e: Error) => current && onError(e.message),
    );
    return () => {
      current = false;
    };
  }, [plan, measured, onError]);

  return { scene: view ? scene : null, probe };
}
