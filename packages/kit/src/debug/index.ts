import type { DebugModule, MountHandle } from "../shell/index.ts";
import { createTelemetryWidget } from "./controls/monitor.ts";
import { el, svgEl } from "./dom.ts";
import { createPanel } from "./panel.ts";
import type { AttachOptions, DebugHandle } from "./types.ts";

export { createPanel } from "./panel.ts";
export { BEZIER_PRESETS, CURVE_PRESETS, bakeCurveLUT, sampleCurve } from "./curve.ts";
export { detectColorFormat, formatColor, parseColor } from "./color.ts";
export { inferSchema } from "./infer.ts";
export { DEBUG_CSS, ensureStyles } from "./styles.ts";
export type * from "./types.ts";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

const isCurve = (v: unknown) =>
  isObj(v) && Array.isArray(v.points) && v.points.length >= 2 &&
  v.points.every((p) => isObj(p) && typeof p.x === "number" && typeof p.y === "number" && Number.isFinite(p.x) && Number.isFinite(p.y));

function mergeSettings(target: Obj, src: Obj) {
  for (const k of Object.keys(target)) {
    if (!(k in src)) continue;
    const [a, b] = [target[k], src[k]];
    if (isObj(a) && isObj(b)) {
      if (isCurve(a)) { if (isCurve(b)) target[k] = b; }
      else mergeSettings(a, b);
    } else if (
      b !== null && typeof a === typeof b &&
      (!Array.isArray(a) || (Array.isArray(b) && b.length === a.length && b.every((x, i) => typeof x === typeof a[i] && (typeof x !== "number" || Number.isFinite(x)))))
    ) target[k] = b;
  }
}

export function attach(handle: MountHandle, signal: AbortSignal, opts: AttachOptions = {}): DebugHandle {
  const panel = createPanel({
    title: opts.title ?? "Hephaestos",
    container: opts.container,
    signal,
    theme: opts.theme,
    collapsed: opts.collapsed,
    detent: opts.detent,
    width: opts.width,
    searchable: opts.searchable,
    refreshMs: opts.refreshMs,
  });
  const telemetry = createTelemetryWidget(handle, panel.signal);
  panel.setHeaderWidget(telemetry.el);
  let customTimings: Record<string, number> | undefined;

  const graph = handle.graph;
  if (graph) {
    const keys = Object.keys(graph.settings);
    if (keys.length) {
      const settings = panel.folder("Settings", { expanded: true });
      for (const k of keys) settings.bind(graph.settings, k, opts.schema?.[k]);
    }
    if (graph.stepNames.length) {
      const steps = panel.folder("Steps", { expanded: true });
      const state: Record<string, boolean> = {};
      for (const name of graph.stepNames) {
        Object.defineProperty(state, name, { enumerable: true, get: () => graph.isEnabled(name), set: (v: boolean) => graph.setEnabled(name, v) });
        steps.bind(state, name, { type: "checkbox" });
      }
    }

    const notify = (msg: string) => {
      panel.toast(msg);
      panel.announce(msg);
    };
    const btn = (label: string, d: string, cls = "hph-btn") =>
      el(
        "button",
        { type: "button", class: cls },
        svgEl("svg", { viewBox: "0 0 24 24", width: 15, height: 15, fill: "none", stroke: "currentColor", "stroke-width": 1.6, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" }, svgEl("path", { d })),
        el("span", {}, label),
      );
    const reset = btn("Reset", "M3 12a9 9 0 1 0 3-6.7L3 8m0-5v5h5");
    const importBtn = btn("Import", "M12 15V3m-5 5 5-5 5 5M4 16v4h16v-4");
    const file = el("input", { type: "file", accept: ".json,application/json", hidden: true, "aria-label": "Import scene JSON" });
    const exportBtn = btn("export scene.json", "M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4", "hph-btn hph-btn-accent");
    const on = (t: EventTarget, type: string, fn: () => void) => t.addEventListener(type, fn, { signal: panel.signal });

    on(reset, "click", () => {
      panel.resetAll();
      notify("Settings reset");
    });
    on(importBtn, "click", () => file.click());
    on(file, "change", async () => {
      const f = file.files?.[0];
      file.value = "";
      if (!f) return;
      try {
        const data: unknown = JSON.parse(await f.text());
        if (panel.signal.aborted) return;
        if (!isObj(data)) throw new Error("not an object");
        if (isObj(data.settings)) mergeSettings(graph.settings, data.settings);
        const walk = (list: unknown) => {
          if (!Array.isArray(list)) return;
          for (const s of list) {
            if (!isObj(s)) continue;
            if (typeof s.name === "string" && graph.stepNames.includes(s.name)) graph.setEnabled(s.name, s.enabled !== false);
            walk(s.children);
          }
        };
        if (Array.isArray(data.nodes)) for (const n of data.nodes) if (isObj(n) && isObj(n.stages)) Object.values(n.stages).forEach(walk);
        panel.refresh();
        notify(`Imported ${f.name}`);
      } catch {
        notify(`Invalid scene file: ${f.name}`);
      }
    });
    on(exportBtn, "click", () => {
      const text = JSON.stringify(graph.toJSON(), null, 2);
      navigator.clipboard?.writeText(text).catch(() => {});
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
      a.download = "scene.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      notify("Exported scene.json");
    });
    panel.setFooter(el("div", { class: "hph-btn-row" }, reset, importBtn, file, exportBtn));
  }

  opts.setup?.(panel, handle);

  const tick = () => {
    if (document.hidden) return;
    telemetry.update(customTimings);
    const ms = handle.frameMs;
    panel.setPillText(`${ms ? Math.round(1000 / ms) : "-"} fps · ${handle.tier}`);
  };
  const timer = setInterval(tick, opts.refreshMs ?? 250);
  panel.signal.addEventListener("abort", () => clearInterval(timer), { once: true });
  tick();

  return {
    panel,
    setPassTimings(next) {
      customTimings = next;
      telemetry.update(customTimings, false);
    },
    refresh() {
      panel.refresh();
      telemetry.update(customTimings, false);
    },
    destroy: () => panel.destroy(),
  };
}

export const configure = (opts: AttachOptions): DebugModule => ({ attach: (handle, signal) => attach(handle, signal, opts) });
