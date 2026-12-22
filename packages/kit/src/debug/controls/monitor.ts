import type { MountHandle } from "../../shell/index.ts";
import type { MonitorBinding, MonitorOptions } from "../types.ts";
import { clamp, formatNumber } from "../infer.ts";
import { el } from "../dom.ts";

const FRAME_BUDGET_MS = 16.67;

type SparklineOpts = {
  capacity: number;
  min?: number;
  max?: number;
  target?: number;
  stroke: (latest: number, css: CSSStyleDeclaration | null) => string;
  formatStat: (n: number) => string;
};

function createSparkline(opts: SparklineOpts) {
  const buf = new Float64Array(Math.max(2, opts.capacity));
  let head = 0;
  let count = 0;
  let latest = NaN;

  const canvas = el("canvas", { class: "hph-sparkline-canvas", height: "42", "aria-hidden": "true" });
  const minEl = el("span", undefined, "min -");
  const avgEl = el("span", undefined, "avg -");
  const maxEl = el("span", undefined, "max -");
  const meta = el("div", { class: "hph-sparkline-meta" }, minEl, avgEl, maxEl);

  const draw = () => {
    if (count === 0) return;
    let dMin = Infinity;
    let dMax = -Infinity;
    let sum = 0;
    for (let i = 0; i < count; i++) {
      const v = buf[i];
      if (v < dMin) dMin = v;
      if (v > dMax) dMax = v;
      sum += v;
    }
    const avg = sum / count;
    minEl.textContent = `min ${opts.formatStat(dMin)}`;
    avgEl.textContent = `avg ${opts.formatStat(avg)}`;
    maxEl.textContent = `max ${opts.formatStat(dMax)}`;

    const rect = canvas.getBoundingClientRect();
    const w = canvas.clientWidth || rect.width;
    const h = canvas.clientHeight || rect.height;
    if (w <= 0 || h <= 0) return;

    const ctx = canvas.getContext?.("2d");
    if (!ctx) return;

    const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    const pw = Math.round(w * dpr);
    const ph = Math.round(h * dpr);
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    let yMin = opts.min ?? dMin;
    let yMax = opts.max ?? dMax;
    if (opts.target !== undefined) {
      if (opts.min === undefined) yMin = Math.min(yMin, opts.target);
      if (opts.max === undefined) yMax = Math.max(yMax, opts.target);
    }
    if (yMax <= yMin) {
      yMin -= 0.5;
      yMax += 0.5;
    }
    const padY = 3;
    const plotH = Math.max(1, h - padY * 2);
    const toY = (v: number) => padY + (1 - clamp((v - yMin) / (yMax - yMin), 0, 1)) * plotH;

    const css = globalThis.getComputedStyle?.(canvas) ?? null;
    if (opts.target !== undefined) {
      const ty = Math.round(toY(opts.target)) + 0.5;
      ctx.save();
      ctx.strokeStyle = css?.getPropertyValue("--hph-text-muted").trim() || "rgba(154,162,177,0.45)";
      ctx.globalAlpha = 0.5;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(0, ty);
      ctx.lineTo(w, ty);
      ctx.stroke();
      ctx.restore();
    }

    const start = (head - count + buf.length) % buf.length;
    const stepX = buf.length > 1 ? w / (buf.length - 1) : w;
    const offsetX = (buf.length - count) * stepX;
    const stroke = opts.stroke(latest, css);

    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      const x = offsetX + i * stepX;
      const y = toY(buf[(start + i) % buf.length]);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.5;
    ctx.lineJoin = "round";
    ctx.stroke();

    ctx.lineTo(offsetX + (count - 1) * stepX, h);
    ctx.lineTo(offsetX, h);
    ctx.closePath();
    ctx.save();
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = stroke;
    ctx.fill();
    ctx.restore();
  };

  return {
    canvas,
    meta,
    push(v: number) {
      if (!Number.isFinite(v)) return;
      buf[head] = v;
      head = (head + 1) % buf.length;
      if (count < buf.length) count++;
      latest = v;
      draw();
    },
  };
}

export function createMonitorControl(
  label: string,
  getter: () => unknown,
  opts: MonitorOptions | undefined,
  signal: AbortSignal,
): MonitorBinding {
  const formatVal = (v: unknown): string => {
    if (opts?.format) return opts.format(v);
    if (typeof v === "number") {
      const s = formatNumber(v, Number.isInteger(v) ? 0 : 2);
      return opts?.unit ? `${s} ${opts.unit}` : s;
    }
    if (v === undefined || v === null) return "-";
    return opts?.unit ? `${String(v)} ${opts.unit}` : String(v);
  };

  const labelEl = el("span", { class: "hph-label" }, label);
  const valEl = el("span", { class: "hph-monitor-val" }, "-");
  const interval = opts?.interval ?? 0;
  let lastText = "";
  let lastSample = -Infinity;

  const shouldSample = () => {
    if (signal.aborted) return false;
    if (interval <= 0) return true;
    const now = typeof performance === "object" ? performance.now() : Date.now();
    if (now - lastSample < interval) return false;
    lastSample = now;
    return true;
  };

  if (!opts?.graph) {
    const row = el("div", { class: "hph-monitor-row" }, labelEl, valEl);
    return {
      el: row,
      sample() {
        if (!shouldSample()) return;
        const text = formatVal(getter());
        if (text !== lastText) {
          lastText = text;
          valEl.textContent = text;
        }
      },
    };
  }

  const header = el("div", { class: "hph-monitor-row" }, labelEl, valEl);
  header.style.padding = "0";
  const spark = createSparkline({
    capacity: opts.samples ?? 60,
    min: opts.min,
    max: opts.max,
    target: opts.target,
    stroke: (_, css) => css?.getPropertyValue("--hph-accent").trim() || "#f59e0b",
    formatStat: (n) => formatNumber(n, Math.abs(n) >= 100 ? 0 : 1),
  });
  const wrap = el("div", { class: "hph-sparkline-wrap" }, header, spark.canvas, spark.meta);

  return {
    el: wrap,
    sample() {
      if (!shouldSample()) return;
      const v = getter();
      const text = formatVal(v);
      if (text !== lastText) {
        lastText = text;
        valEl.textContent = text;
      }
      if (typeof v === "number" && Number.isFinite(v)) spark.push(v);
    },
  };
}

export function createTelemetryWidget(
  handle: MountHandle,
  signal: AbortSignal,
): { el: HTMLElement; update(timings?: Record<string, number>, recordFrame?: boolean): void } {
  const statusDot = el("span", { class: "hph-status-dot", "aria-hidden": "true" });
  const statusText = el("span", undefined, `status ${handle.status}`);
  const statusPill = el("span", { class: "hph-stat-pill" }, statusDot, statusText);
  const tierPill = el("span", { class: "hph-stat-pill" }, `tier ${handle.tier}`);
  const framePill = el("span", { class: "hph-stat-pill" }, "frame 0.0 ms");
  const fpsPill = el("span", { class: "hph-stat-pill" }, "0 fps");
  const qualityPill = el("span", { class: "hph-stat-pill" }, "quality off (1.00x)");
  const resPill = el("span", { class: "hph-stat-pill" }, "res -");
  const pills = el("div", { class: "hph-stat-pills" }, statusPill, tierPill, framePill, fpsPill, qualityPill, resPill);

  const spark = createSparkline({
    capacity: 60,
    min: 0,
    target: 16.7,
    stroke: (ms, css) =>
      ms <= 17
        ? css?.getPropertyValue("--hph-ok").trim() || "#34d399"
        : ms <= 33
          ? css?.getPropertyValue("--hph-warn").trim() || "#fbbf24"
          : css?.getPropertyValue("--hph-err").trim() || "#f87171",
    formatStat: (n) => `${n.toFixed(1)} ms`,
  });
  const sparkWrap = el("div", { class: "hph-sparkline-wrap" }, spark.canvas, spark.meta);

  const passesList = el("div", { class: "hph-passes" });
  const passesPre = el("pre", { class: "hph-sr-only", "data-pass-timings": "" });
  const passesWrap = el("div", { class: "hph-passes", hidden: true }, passesList, passesPre);

  const root = el("div", { class: "hph-telemetry" }, pills, sparkWrap, passesWrap);

  const update = (timings?: Record<string, number>, recordFrame = true) => {
    if (signal.aborted) return;

    const status = handle.status;
    statusDot.style.backgroundColor =
      status === "running" ? "var(--hph-ok)" : status === "degraded" || status === "loading" ? "var(--hph-warn)" : "var(--hph-err)";
    statusText.textContent = `status ${status}`;
    tierPill.textContent = `tier ${handle.tier}`;

    const ms = Number.isFinite(handle.frameMs) && handle.frameMs > 0 ? handle.frameMs : 0;
    const fps = ms > 0 ? Math.round(1000 / ms) : 0;
    framePill.textContent = `frame ${ms.toFixed(1)} ms`;
    fpsPill.textContent = `${fps} fps`;

    const q = handle.quality;
    qualityPill.textContent = `quality ${q?.level ?? "off"} (${(q?.scale ?? 1).toFixed(2)}x)`;

    const c = handle.canvas;
    resPill.textContent = `res ${c ? `${c.width}x${c.height}` : "-"}`;

    if (recordFrame && ms > 0) spark.push(ms);

    const t = timings ?? handle.passTimings;
    const entries = Object.entries(t).filter(([, v]) => typeof v === "number" && Number.isFinite(v));
    if (entries.length === 0) {
      passesWrap.hidden = true;
      passesList.replaceChildren();
      passesPre.textContent = "";
      return;
    }
    passesWrap.hidden = false;
    passesList.replaceChildren(
      ...entries.map(([name, v]) => {
        const fill = el("div", { class: "hph-pass-fill" });
        fill.style.width = `${clamp((v / FRAME_BUDGET_MS) * 100, 0, 100).toFixed(1)}%`;
        return el(
          "div",
          { class: "hph-pass-row" },
          el("span", { class: "hph-label" }, name),
          el("div", { class: "hph-pass-bar" }, fill),
          el("span", undefined, `${v.toFixed(2)} ms`),
        );
      }),
    );
    passesPre.textContent = entries.map(([k, v]) => `${k.padEnd(14)} ${v.toFixed(2)} ms`).join("\n");
  };

  update();
  return { el: root, update };
}
