import {
  BEZIER_PRESETS,
  CURVE_PRESETS,
  insertCurvePoint,
  isBezierTuple,
  normalizeCurve,
  removeCurvePoint,
  sampleCurve,
} from "../curve.ts";
import { createRow, el, pointerDrag, svgEl } from "../dom.ts";
import { clamp, formatNumber, valuesEqual } from "../infer.ts";
import type { BezierTuple, ControlContext, ControlView, CurveData, CurveSchema, CurveValue } from "../types.ts";

const VW = 240;
const VH = 140;
const PAD_L = 18;
const PAD_R = 14;
const PAD_T = 16;
const PAD_B = 16;
const PLOT_W = VW - PAD_L - PAD_R;
const PLOT_H = VH - PAD_T - PAD_B;
const SAMPLES = 64;
const MIN_GAP = 0.005;

const PRESET_LABELS: Record<string, string> = {
  linear: "Linear",
  ease: "Ease",
  easeIn: "Ease In",
  easeOut: "Ease Out",
  easeInOut: "In/Out",
  spring: "Spring",
  sCurve: "S-Curve",
  bell: "Bell",
  inverse: "Inverse",
};

const fmt = (n: number) => formatNumber(n, 2);

const svgPoint = (svg: SVGSVGElement, clientX: number, clientY: number) => {
  const r = svg.getBoundingClientRect();
  return {
    x: ((clientX - r.left) / Math.max(1, r.width)) * VW,
    y: ((clientY - r.top) / Math.max(1, r.height)) * VH,
  };
};

function curveBounds(curve: CurveValue): [number, number] {
  let lo = 0;
  let hi = 1;
  if (isBezierTuple(curve)) {
    lo = Math.min(lo, curve[1], curve[3]);
    hi = Math.max(hi, curve[1], curve[3]);
  }
  for (let i = 0; i < SAMPLES; i++) {
    const y = sampleCurve(curve, i / (SAMPLES - 1));
    if (y < lo) lo = y;
    if (y > hi) hi = y;
  }
  if (lo < 0) lo -= 0.06;
  if (hi > 1) hi += 0.06;
  return [lo, hi];
}

function buildCurvePaths(curve: CurveValue, left: number, top: number, w: number, h: number, yMin: number, yMax: number) {
  const span = Math.max(1e-6, yMax - yMin);
  const tx = (x: number) => left + x * w;
  const ty = (y: number) => top + ((yMax - y) / span) * h;
  let stroke = "";
  for (let i = 0; i < SAMPLES; i++) {
    const x = i / (SAMPLES - 1);
    const y = sampleCurve(curve, x);
    stroke += `${i === 0 ? "M" : "L"}${tx(x).toFixed(2)},${ty(y).toFixed(2)}`;
  }
  const y0 = ty(0).toFixed(2);
  const area = `${stroke}L${tx(1).toFixed(2)},${y0}L${tx(0).toFixed(2)},${y0}Z`;
  return { stroke, area, tx, ty };
}

export function createCurveControl(ctx: ControlContext<CurveValue>, schema: CurveSchema): ControlView {
  const mode: "bezier" | "spline" = schema.mode ?? (isBezierTuple(ctx.initialValue) ? "bezier" : "spline");
  const initialCurve = normalizeCurve(ctx.initialValue, mode, schema.interpolation);
  let current: CurveValue = initialCurve;
  let expanded = Boolean(schema.expanded);
  let disabled = Boolean(schema.disabled);
  let activeIndex: number | null = null;
  let dragBounds: [number, number] | null = null;

  const { row, controlEl, drawerEl } = createRow(ctx as ControlContext, {
    type: "curve",
    stacked: true,
    drawer: true,
  });
  const drawerId = `${ctx.id}-drawer`;
  drawerEl!.id = drawerId;

  const thumbPath = svgEl("path", {
    fill: "none",
    stroke: "var(--hph-accent)",
    "stroke-width": 1.8,
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
  });
  const thumbSvg = svgEl(
    "svg",
    { viewBox: "0 0 60 22", preserveAspectRatio: "none", "aria-hidden": "true", style: "width:52px;height:18px;flex:none" },
    thumbPath,
  );
  const readoutEl = el("span", {
    style: "flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:10.5px var(--hph-font-mono);font-variant-numeric:tabular-nums;color:var(--hph-text-muted);text-align:right",
  });
  const previewBtn = el(
    "button",
    {
      type: "button",
      class: "hph-curve-preview",
      id: ctx.id,
      "aria-expanded": String(expanded),
      "aria-controls": drawerId,
      "aria-labelledby": `${ctx.id}-label`,
      style: "display:flex;align-items:center;gap:6px;padding:0 7px",
    },
    thumbSvg,
    readoutEl,
  );
  controlEl.append(previewBtn);

  const editor = el("div", { class: "hph-curve-editor" });
  const gridLayer = svgEl("g", { "aria-hidden": "true" });
  const areaPath = svgEl("path", { fill: "var(--hph-accent-soft)", "aria-hidden": "true" });
  const curvePath = svgEl("path", {
    fill: "none",
    stroke: "var(--hph-accent)",
    "stroke-width": 2,
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    "aria-hidden": "true",
  });
  const handleLayer = svgEl("g");
  const svg = svgEl(
    "svg",
    { class: "hph-curve-svg", viewBox: `0 0 ${VW} ${VH}`, role: "group", "aria-label": `${ctx.label} curve editor` },
    gridLayer,
    areaPath,
    curvePath,
    handleLayer,
  );

  const presetWrap = el("div", { class: "hph-curve-presets" });
  const infoEl = el("div", { class: "hph-curve-info" });
  const presetBtns = new Map<string, HTMLButtonElement>();
  let interpBtn: HTMLButtonElement | undefined;
  let addPtBtn: HTMLButtonElement | undefined;
  let remPtBtn: HTMLButtonElement | undefined;

  if (schema.presets !== false) {
    const table = mode === "bezier" ? BEZIER_PRESETS : CURVE_PRESETS;
    for (const [name, preset] of Object.entries(table)) {
      const btn = el(
        "button",
        { type: "button", class: "hph-curve-preset-btn", "aria-pressed": "false" },
        PRESET_LABELS[name] ?? name,
      );
      btn.addEventListener(
        "click",
        () => {
          if (disabled) return;
          activeIndex = null;
          commit(normalizeCurve(preset, mode, schema.interpolation), true);
        },
        { signal: ctx.signal },
      );
      presetBtns.set(name, btn);
      presetWrap.append(btn);
    }
  }

  if (mode === "spline") {
    addPtBtn = el("button", { type: "button", class: "hph-curve-preset-btn", "aria-label": "Add curve point" }, "+ Pt");
    remPtBtn = el("button", { type: "button", class: "hph-curve-preset-btn", "aria-label": "Remove selected curve point" }, "− Pt");
    addPtBtn.addEventListener(
      "click",
      () => {
        if (disabled || isBezierTuple(current)) return;
        const pts = current.points;
        let best = 0;
        for (let i = 1; i < pts.length - 1; i++) {
          if (pts[i + 1].x - pts[i].x > pts[best + 1].x - pts[best].x) best = i;
        }
        const nx = (pts[best].x + pts[best + 1].x) * 0.5;
        const ny = clamp((pts[best].y + pts[best + 1].y) * 0.5, 0, 1);
        const nextPts = insertCurvePoint(pts, nx, ny);
        activeIndex = nextPts.findIndex((pt) => Math.abs(pt.x - nx) < 1e-6);
        commit({ points: nextPts, interpolation: current.interpolation }, true);
        if (activeIndex >= 0) splineHandles[activeIndex]?.g.focus({ preventScroll: true });
      },
      { signal: ctx.signal },
    );
    remPtBtn.addEventListener(
      "click",
      () => {
        if (disabled || isBezierTuple(current) || activeIndex === null) return;
        const pts = current.points;
        if (activeIndex <= 0 || activeIndex >= pts.length - 1) return;
        const nextIdx = Math.max(0, activeIndex - 1);
        commit({ points: removeCurvePoint(pts, activeIndex), interpolation: current.interpolation }, true);
        activeIndex = nextIdx;
        splineHandles[activeIndex]?.g.focus({ preventScroll: true });
      },
      { signal: ctx.signal },
    );
    interpBtn = el("button", { type: "button", class: "hph-curve-preset-btn", style: "margin-left:auto" });
    interpBtn.addEventListener(
      "click",
      () => {
        if (disabled || isBezierTuple(current)) return;
        const nextInterp = current.interpolation === "linear" ? "smooth" : "linear";
        commit({ points: current.points.map((p) => ({ ...p })), interpolation: nextInterp }, true);
      },
      { signal: ctx.signal },
    );
    presetWrap.append(addPtBtn, remPtBtn, interpBtn);
  }

  editor.append(svg);
  if (presetWrap.childElementCount > 0) editor.append(presetWrap);
  editor.append(infoEl);
  drawerEl!.append(editor);
  drawerEl!.hidden = !expanded;

  const commit = (next: CurveValue, isCommit: boolean) => {
    current = next;
    render();
    ctx.set(
      isBezierTuple(next)
        ? ([...next] as BezierTuple)
        : ({ points: next.points.map((p) => ({ ...p })), interpolation: next.interpolation } as CurveData),
      { commit: isCommit, source: "ui" },
    );
  };

  let bezierRefs:
    | {
        stem1: SVGLineElement;
        stem2: SVGLineElement;
        ep0: SVGCircleElement;
        ep1: SVGCircleElement;
        g1: SVGGElement;
        dot1: SVGCircleElement;
        g2: SVGGElement;
        dot2: SVGCircleElement;
      }
    | undefined;

  let splineHandles: { g: SVGGElement; dot: SVGCircleElement; hit: SVGCircleElement }[] = [];

  const getBounds = (): [number, number] => dragBounds ?? (mode === "bezier" ? curveBounds(current) : [0, 1]);

  let lastGridBounds = "";
  const drawGrid = (tx: (x: number) => number, ty: (y: number) => number, key: string) => {
    if (key === lastGridBounds) return;
    lastGridBounds = key;
    gridLayer.replaceChildren();
    const x0 = tx(0);
    const x1 = tx(1);
    const y0 = ty(0);
    const y1 = ty(1);
    gridLayer.append(
      svgEl("rect", {
        x: x0.toFixed(2),
        y: y1.toFixed(2),
        width: (x1 - x0).toFixed(2),
        height: (y0 - y1).toFixed(2),
        fill: "none",
        stroke: "currentColor",
        "stroke-opacity": 0.14,
        "stroke-width": 1,
      }),
    );
    for (const f of [0.25, 0.5, 0.75]) {
      const gx = tx(f).toFixed(2);
      const gy = ty(f).toFixed(2);
      gridLayer.append(
        svgEl("line", { x1: gx, y1: y1.toFixed(2), x2: gx, y2: y0.toFixed(2), stroke: "currentColor", "stroke-opacity": 0.08, "stroke-width": 1 }),
        svgEl("line", { x1: x0.toFixed(2), y1: gy, x2: x1.toFixed(2), y2: gy, stroke: "currentColor", "stroke-opacity": 0.08, "stroke-width": 1 }),
      );
    }
    gridLayer.append(
      svgEl("line", {
        x1: x0.toFixed(2),
        y1: y0.toFixed(2),
        x2: x1.toFixed(2),
        y2: y1.toFixed(2),
        stroke: "currentColor",
        "stroke-opacity": 0.22,
        "stroke-width": 1,
        "stroke-dasharray": "3 3",
      }),
    );
  };

  const ensureBezierHandles = () => {
    if (bezierRefs) return bezierRefs;
    const stemAttrs = { stroke: "var(--hph-text-muted)", "stroke-opacity": 0.65, "stroke-width": 1, "stroke-dasharray": "3 2", "aria-hidden": "true" };
    const stem1 = svgEl("line", stemAttrs);
    const stem2 = svgEl("line", stemAttrs);
    const ep0 = svgEl("circle", { r: 3, fill: "var(--hph-text-muted)", "aria-hidden": "true" });
    const ep1 = svgEl("circle", { r: 3, fill: "var(--hph-text-muted)", "aria-hidden": "true" });

    const makeHandle = (idx: 0 | 1) => {
      const dot = svgEl("circle", { r: 5, fill: "var(--hph-accent)", stroke: "var(--hph-text)", "stroke-width": 1.4, "aria-hidden": "true" });
      const hit = svgEl("circle", { r: 14, fill: "transparent", style: "cursor:grab" });
      const g = svgEl(
        "g",
        { tabindex: 0, role: "slider", "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": 0, "aria-label": `Control point ${idx + 1}` },
        dot,
        hit,
      );
      const xIdx = idx === 0 ? 0 : 2;
      const yIdx = idx === 0 ? 1 : 3;

      pointerDrag(
        g,
        {
          onStart(info) {
            if (disabled || !isBezierTuple(current)) return false;
            info.event.stopPropagation();
            activeIndex = idx;
            dragBounds = curveBounds(current);
            g.focus({ preventScroll: true });
            ctx.beginTransaction();
          },
          onMove(info) {
            if (!isBezierTuple(current) || !dragBounds) return;
            const [yMin, yMax] = dragBounds;
            const p = svgPoint(svg, info.event.clientX, info.event.clientY);
            const nx = clamp((p.x - PAD_L) / PLOT_W, 0, 1);
            const ny = clamp(yMax - ((p.y - PAD_T) / PLOT_H) * (yMax - yMin), -1, 2);
            const next: BezierTuple = [...current];
            next[xIdx] = nx;
            next[yIdx] = ny;
            commit(next, false);
          },
          onEnd() {
            dragBounds = null;
            render();
            ctx.commitTransaction();
          },
        },
        ctx.signal,
      );

      g.addEventListener(
        "focus",
        () => {
          activeIndex = idx;
          updateInfo();
        },
        { signal: ctx.signal },
      );

      g.addEventListener(
        "keydown",
        (e) => {
          if (disabled || !isBezierTuple(current)) return;
          const delta = e.shiftKey ? 0.005 : e.altKey ? 0.1 : 0.02;
          const next: BezierTuple = [...current];
          if (e.key === "ArrowLeft") next[xIdx] = clamp(next[xIdx] - delta, 0, 1);
          else if (e.key === "ArrowRight") next[xIdx] = clamp(next[xIdx] + delta, 0, 1);
          else if (e.key === "ArrowUp") next[yIdx] = clamp(next[yIdx] + delta, -1, 2);
          else if (e.key === "ArrowDown") next[yIdx] = clamp(next[yIdx] - delta, -1, 2);
          else return;
          e.preventDefault();
          commit(next, true);
        },
        { signal: ctx.signal },
      );
      return { g, dot };
    };

    const h1 = makeHandle(0);
    const h2 = makeHandle(1);
    handleLayer.append(stem1, stem2, ep0, ep1, h1.g, h2.g);
    bezierRefs = { stem1, stem2, ep0, ep1, g1: h1.g, dot1: h1.dot, g2: h2.g, dot2: h2.dot };
    return bezierRefs;
  };

  const syncSplineHandleCount = (count: number) => {
    while (splineHandles.length > count) splineHandles.pop()!.g.remove();
    while (splineHandles.length < count) {
      const idx = splineHandles.length;
      const dot = svgEl("circle", { r: 4.5, stroke: "var(--hph-text)", "stroke-width": 1.3, "aria-hidden": "true" });
      const hit = svgEl("circle", { r: 14, fill: "transparent", style: "cursor:grab" });
      const g = svgEl(
        "g",
        { tabindex: 0, role: "slider", "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": 0, "aria-label": `Curve point ${idx + 1}` },
        dot,
        hit,
      );

      pointerDrag(
        g,
        {
          onStart(info) {
            if (disabled || isBezierTuple(current)) return false;
            info.event.stopPropagation();
            activeIndex = idx;
            g.focus({ preventScroll: true });
            ctx.beginTransaction();
            updateInfo();
          },
          onMove(info) {
            if (isBezierTuple(current)) return;
            const pts = current.points;
            if (idx >= pts.length) return;
            const p = svgPoint(svg, info.event.clientX, info.event.clientY);
            const rawX = (p.x - PAD_L) / PLOT_W;
            const rawY = clamp(1 - (p.y - PAD_T) / PLOT_H, 0, 1);
            const last = pts.length - 1;
            const nx = idx === 0 ? 0 : idx === last ? 1 : clamp(rawX, pts[idx - 1].x + MIN_GAP, pts[idx + 1].x - MIN_GAP);
            const nextPts = pts.map((pt, i) => (i === idx ? { x: nx, y: rawY } : { ...pt }));
            commit({ points: nextPts, interpolation: current.interpolation }, false);
          },
          onEnd() {
            ctx.commitTransaction();
          },
        },
        ctx.signal,
      );

      g.addEventListener(
        "dblclick",
        (e) => {
          if (disabled || isBezierTuple(current)) return;
          e.stopPropagation();
          e.preventDefault();
          if (idx <= 0 || idx >= current.points.length - 1) return;
          activeIndex = null;
          commit({ points: removeCurvePoint(current.points, idx), interpolation: current.interpolation }, true);
        },
        { signal: ctx.signal },
      );

      g.addEventListener(
        "focus",
        () => {
          activeIndex = idx;
          renderHandles();
          updateInfo();
        },
        { signal: ctx.signal },
      );

      g.addEventListener(
        "keydown",
        (e) => {
          if (disabled || isBezierTuple(current)) return;
          const pts = current.points;
          if (idx >= pts.length) return;
          const last = pts.length - 1;
          if ((e.key === "Delete" || e.key === "Backspace") && idx > 0 && idx < last) {
            e.preventDefault();
            activeIndex = Math.max(0, idx - 1);
            commit({ points: removeCurvePoint(pts, idx), interpolation: current.interpolation }, true);
            splineHandles[activeIndex]?.g.focus({ preventScroll: true });
            return;
          }
          const delta = e.shiftKey ? 0.005 : e.altKey ? 0.1 : 0.02;
          const next = { ...pts[idx] };
          if (e.key === "ArrowLeft" && idx > 0 && idx < last) next.x = clamp(next.x - delta, pts[idx - 1].x + MIN_GAP, pts[idx + 1].x - MIN_GAP);
          else if (e.key === "ArrowRight" && idx > 0 && idx < last) next.x = clamp(next.x + delta, pts[idx - 1].x + MIN_GAP, pts[idx + 1].x - MIN_GAP);
          else if (e.key === "ArrowUp") next.y = clamp(next.y + delta, 0, 1);
          else if (e.key === "ArrowDown") next.y = clamp(next.y - delta, 0, 1);
          else return;
          e.preventDefault();
          commit({ points: pts.map((pt, i) => (i === idx ? next : { ...pt })), interpolation: current.interpolation }, true);
        },
        { signal: ctx.signal },
      );

      handleLayer.append(g);
      splineHandles.push({ g, dot, hit });
    }
  };

  let lastTx = (x: number) => PAD_L + x * PLOT_W;
  let lastTy = (y: number) => PAD_T + (1 - y) * PLOT_H;

  const renderHandles = () => {
    if (isBezierTuple(current)) {
      const refs = ensureBezierHandles();
      const [x1, y1, x2, y2] = current;
      const sx0 = lastTx(0);
      const sy0 = lastTy(0);
      const sx1 = lastTx(1);
      const sy1 = lastTy(1);
      const p1x = lastTx(x1);
      const p1y = lastTy(y1);
      const p2x = lastTx(x2);
      const p2y = lastTy(y2);
      refs.ep0.setAttribute("cx", sx0.toFixed(2));
      refs.ep0.setAttribute("cy", sy0.toFixed(2));
      refs.ep1.setAttribute("cx", sx1.toFixed(2));
      refs.ep1.setAttribute("cy", sy1.toFixed(2));
      refs.stem1.setAttribute("x1", sx0.toFixed(2));
      refs.stem1.setAttribute("y1", sy0.toFixed(2));
      refs.stem1.setAttribute("x2", p1x.toFixed(2));
      refs.stem1.setAttribute("y2", p1y.toFixed(2));
      refs.stem2.setAttribute("x1", sx1.toFixed(2));
      refs.stem2.setAttribute("y1", sy1.toFixed(2));
      refs.stem2.setAttribute("x2", p2x.toFixed(2));
      refs.stem2.setAttribute("y2", p2y.toFixed(2));
      refs.g1.setAttribute("transform", `translate(${p1x.toFixed(2)},${p1y.toFixed(2)})`);
      refs.g2.setAttribute("transform", `translate(${p2x.toFixed(2)},${p2y.toFixed(2)})`);
      refs.g1.setAttribute("aria-valuenow", String(Math.round(x1 * 100)));
      refs.g2.setAttribute("aria-valuenow", String(Math.round(x2 * 100)));
      refs.g1.setAttribute("aria-valuetext", `${fmt(x1)}, ${fmt(y1)}`);
      refs.g2.setAttribute("aria-valuetext", `${fmt(x2)}, ${fmt(y2)}`);
      refs.g1.tabIndex = disabled ? -1 : 0;
      refs.g2.tabIndex = disabled ? -1 : 0;
      refs.g1.setAttribute("aria-disabled", String(disabled));
      refs.g2.setAttribute("aria-disabled", String(disabled));
    } else {
      const pts = current.points;
      syncSplineHandleCount(pts.length);
      for (let i = 0; i < pts.length; i++) {
        const { g, dot } = splineHandles[i];
        const px = lastTx(pts[i].x);
        const py = lastTy(pts[i].y);
        const isEnd = i === 0 || i === pts.length - 1;
        g.setAttribute("transform", `translate(${px.toFixed(2)},${py.toFixed(2)})`);
        g.setAttribute("aria-label", `Curve point ${i + 1}`);
        g.setAttribute("aria-valuenow", String(Math.round(pts[i].y * 100)));
        g.setAttribute("aria-valuetext", `${fmt(pts[i].x)}, ${fmt(pts[i].y)}`);
        g.setAttribute("aria-disabled", String(disabled));
        g.tabIndex = disabled ? -1 : 0;
        dot.setAttribute("fill", activeIndex === i ? "var(--hph-text)" : isEnd ? "var(--hph-text-muted)" : "var(--hph-accent)");
        dot.setAttribute("stroke", activeIndex === i ? "var(--hph-accent)" : "var(--hph-text)");
      }
    }
  };

  const updateInfo = () => {
    if (isBezierTuple(current)) {
      infoEl.textContent = current.map(fmt).join(", ");
    } else if (activeIndex !== null && current.points[activeIndex]) {
      const p = current.points[activeIndex];
      infoEl.textContent = `Pt ${activeIndex + 1}: (${fmt(p.x)}, ${fmt(p.y)}) · Dbl-click to add/remove`;
    } else {
      infoEl.textContent = `${current.points.length} pts · Dbl-click to add/remove`;
    }
  };

  const render = () => {
    const [tMin, tMax] = curveBounds(current);
    const thumb = buildCurvePaths(current, 2, 2, 56, 18, tMin, tMax);
    thumbPath.setAttribute("d", thumb.stroke);

    readoutEl.textContent = isBezierTuple(current)
      ? current.map((n) => formatNumber(n, 2)).join(", ")
      : `${current.points.length} pts`;

    const [yMin, yMax] = getBounds();
    const main = buildCurvePaths(current, PAD_L, PAD_T, PLOT_W, PLOT_H, yMin, yMax);
    lastTx = main.tx;
    lastTy = main.ty;
    drawGrid(main.tx, main.ty, `${yMin.toFixed(3)}:${yMax.toFixed(3)}`);
    areaPath.setAttribute("d", main.area);
    curvePath.setAttribute("d", main.stroke);
    renderHandles();
    updateInfo();

    const table = mode === "bezier" ? BEZIER_PRESETS : CURVE_PRESETS;
    for (const [name, btn] of presetBtns) {
      btn.setAttribute("aria-pressed", String(valuesEqual(current, normalizeCurve(table[name], mode, schema.interpolation))));
    }
    if (interpBtn && !isBezierTuple(current)) {
      const smooth = current.interpolation !== "linear";
      interpBtn.textContent = smooth ? "Smooth" : "Linear";
      interpBtn.setAttribute("aria-pressed", String(smooth));
    }
    if (remPtBtn && !isBezierTuple(current)) {
      remPtBtn.disabled = disabled || activeIndex === null || activeIndex <= 0 || activeIndex >= current.points.length - 1;
    }
  };

  if (mode === "spline") {
    svg.addEventListener(
      "dblclick",
      (e) => {
        if (disabled || isBezierTuple(current)) return;
        const p = svgPoint(svg, e.clientX, e.clientY);
        const nx = clamp((p.x - PAD_L) / PLOT_W, 0, 1);
        const ny = clamp(1 - (p.y - PAD_T) / PLOT_H, 0, 1);
        const nextPts = insertCurvePoint(current.points, nx, ny);
        activeIndex = nextPts.findIndex((pt) => Math.abs(pt.x - nx) < 1e-6 && Math.abs(pt.y - ny) < 1e-6);
        commit({ points: nextPts, interpolation: current.interpolation }, true);
        if (activeIndex >= 0) splineHandles[activeIndex]?.g.focus({ preventScroll: true });
      },
      { signal: ctx.signal },
    );
  }

  previewBtn.addEventListener(
    "click",
    () => {
      expanded = !expanded;
      drawerEl!.hidden = !expanded;
      previewBtn.setAttribute("aria-expanded", String(expanded));
      if (expanded) drawerEl!.scrollIntoView?.({ block: "nearest" });
    },
    { signal: ctx.signal },
  );

  const setDisabled = (next: boolean) => {
    disabled = next;
    previewBtn.disabled = next;
    for (const btn of presetBtns.values()) btn.disabled = next;
    if (interpBtn) interpBtn.disabled = next;
    if (addPtBtn) addPtBtn.disabled = next;
    if (remPtBtn && next) remPtBtn.disabled = true;
    renderHandles();
  };

  render();
  if (disabled) setDisabled(true);

  return {
    el: row,
    sync(value: unknown) {
      current = normalizeCurve(value, mode, schema.interpolation);
      render();
    },
    setDisabled,
  };
}
