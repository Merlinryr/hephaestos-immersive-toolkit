import { createRow, el, pointerDrag, scrub, svgEl, uid } from "../dom.ts";
import { clamp, formatNumber, snapStep, valuesEqual } from "../infer.ts";
import type { ControlContext, ControlView, Vec2Like, Vec2Schema, Vec3Like, Vec3Schema, Vec4Like, Vec4Schema } from "../types.ts";

const AXES = ["x", "y", "z", "w"] as const;
const LOCK_ICON = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 14l4-4"/><path d="M10.5 7.5l2-2a4 4 0 0 1 5.6 5.6l-2 2"/><path d="M13.5 16.5l-2 2a4 4 0 0 1-5.6-5.6l2-2"/></svg>';
const PAD_ICON = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="12" cy="12" r="3"/></svg>';
const SPHERE_ICON = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/></svg>';

type VecBase = {
  min?: number | readonly number[];
  max?: number | readonly number[];
  step?: number;
  precision?: number;
  lockable?: boolean;
  normalize?: boolean;
  disabled?: boolean;
  labels?: readonly string[];
};

const finiteOr = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);

const readVec = (v: unknown, n: number): number[] => {
  if (Array.isArray(v)) return Array.from({ length: n }, (_, i) => finiteOr(v[i], 0));
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : undefined;
  return Array.from({ length: n }, (_, i) => finiteOr(o?.[AXES[i]], 0));
};

const writeVec = <T>(nums: readonly number[], asArray: boolean): T => {
  if (asArray) return nums.slice() as T;
  const out: Record<string, number> = {};
  for (let i = 0; i < nums.length; i++) out[AXES[i]] = nums[i];
  return out as T;
};

const axisBound = (bound: number | readonly number[] | undefined, i: number): number | undefined => {
  const val = typeof bound === "number" ? bound : Array.isArray(bound) ? bound[i] : undefined;
  return typeof val === "number" && Number.isFinite(val) ? val : undefined;
};

const normalizeVec = (nums: readonly number[], fallback: readonly number[]): number[] => {
  const len = Math.hypot(...nums);
  return len > 1e-8 ? nums.map((c) => c / len) : fallback.slice();
};

const iconBtn = (cls: string, svg: string, attrs: Record<string, string>) => {
  const btn = el("button", { type: "button", class: cls, ...attrs });
  btn.innerHTML = svg;
  return btn;
};

function createVecCore<T extends Vec2Like | Vec3Like | Vec4Like>(
  ctx: ControlContext<T>,
  dim: 2 | 3 | 4,
  schema: VecBase,
  opts: {
    type: "vec2" | "vec3" | "vec4";
    fallbackNorm?: readonly number[];
    padIcon?: string;
    hasDrawer?: boolean;
    onSync?: (nums: readonly number[]) => void;
    onDisabled?: (disabled: boolean) => void;
  },
) {
  const asArray = Array.isArray(ctx.initialValue);
  const step = schema.step && schema.step > 0 ? schema.step : 0.01;
  const precision = schema.precision;
  const mins = Array.from({ length: dim }, (_, i) => axisBound(schema.min, i));
  const maxs = Array.from({ length: dim }, (_, i) => axisBound(schema.max, i));
  const norm = Boolean(schema.normalize && opts.fallbackNorm);
  const fallback = opts.fallbackNorm ?? [];
  const normalizeIfNeeded = (nums: number[]) => (norm ? normalizeVec(nums, fallback) : nums);
  const clampAxis = (i: number, n: number) => {
    const snapped = norm ? n : snapStep(n, step, mins[i] ?? 0);
    return clamp(snapped, mins[i] ?? -Infinity, maxs[i] ?? Infinity);
  };
  const initialNums = normalizeIfNeeded(readVec(ctx.initialValue, dim));
  const initialOut = writeVec<T>(initialNums, asArray);

  let current = initialNums.slice();
  let locked = false;
  let disabled = Boolean(schema.disabled);
  let expanded = false;

  const { row, controlEl, drawerEl } = createRow(ctx as ControlContext, {
    type: opts.type,
    stacked: true,
    drawer: opts.hasDrawer,
  });
  if (drawerEl) drawerEl.id = `${ctx.id}-drawer`;

  const grid = el("div", { class: `hph-vec-grid hph-vec-grid-${dim}` });
  const inputs: HTMLInputElement[] = [];

  const renderInputs = () => {
    for (let i = 0; i < dim; i++) {
      if (document.activeElement !== inputs[i]) inputs[i].value = formatNumber(current[i], precision);
    }
    opts.onSync?.(current);
  };

  const applyNums = (nextRaw: number[], commit: boolean) => {
    const next = normalizeIfNeeded(nextRaw.map((n, i) => (norm ? n : clampAxis(i, n))));
    current = next;
    renderInputs();
    ctx.set(writeVec<T>(next, asArray), { commit, source: "ui" });
  };

  const applyAxis = (base: readonly number[], i: number, raw: number, commit: boolean) => {
    const target = norm ? raw : clampAxis(i, raw);
    const next = base.slice();
    if (locked && !norm) {
      const old = base[i];
      if (Math.abs(old) > 1e-8) {
        const ratio = target / old;
        for (let j = 0; j < dim; j++) next[j] = j === i ? target : base[j] * ratio;
      } else {
        const delta = target - old;
        for (let j = 0; j < dim; j++) next[j] = j === i ? target : base[j] + delta;
      }
    } else {
      next[i] = target;
    }
    applyNums(next, commit);
  };

  for (let i = 0; i < dim; i++) {
    const axis = AXES[i];
    const axisLabel = schema.labels?.[i] ?? axis.toUpperCase();
    const tag = el(
      "span",
      {
        class: "hph-axis-tag",
        "data-axis": axis,
        title: `Drag to scrub ${axisLabel}`,
        "aria-hidden": "true",
        style: "cursor:ew-resize;touch-action:none",
      },
      axisLabel,
    );
    const input = el("input", {
      type: "number",
      class: "hph-num-input",
      id: i === 0 ? ctx.id : undefined,
      step: String(step),
      min: mins[i],
      max: maxs[i],
      "aria-label": `${ctx.label} ${axisLabel}`,
    }) as HTMLInputElement;
    input.value = formatNumber(current[i], precision);

    let focusStart: number[] | null = null;
    let dirty = false;
    input.addEventListener("focus", () => {
      focusStart = current.slice();
      dirty = false;
    }, { signal: ctx.signal });
    input.addEventListener(
      "input",
      () => {
        if (disabled) return;
        dirty = true;
        const n = Number.parseFloat(input.value);
        if (Number.isFinite(n)) applyAxis(focusStart ?? current, i, n, false);
      },
      { signal: ctx.signal },
    );
    const commitInput = () => {
      if (disabled) return;
      const n = Number.parseFloat(input.value);
      if (Number.isFinite(n)) applyAxis(focusStart ?? current, i, n, true);
      else if (dirty && focusStart) applyNums(focusStart, true);
      dirty = false;
      focusStart = current.slice();
      input.value = formatNumber(current[i], precision);
    };
    input.addEventListener("change", commitInput, { signal: ctx.signal });
    input.addEventListener("blur", () => {
      if (dirty) commitInput();
      focusStart = null;
    }, { signal: ctx.signal });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") commitInput();
      else if (e.key === "Escape") {
        if (dirty && focusStart) applyNums(focusStart, true);
        dirty = false;
        input.value = formatNumber(current[i], precision);
      }
    }, { signal: ctx.signal });

    let dragStart = current.slice();
    let acc = 0;
    for (const target of [tag, input]) {
      scrub(target, {
        disabled: () => disabled,
        start() {
          dragStart = current.slice();
          acc = 0;
          ctx.beginTransaction();
        },
        move(dx, mult) {
          acc += dx * step * mult;
          applyAxis(dragStart, i, dragStart[i] + acc, false);
        },
        end: () => ctx.commitTransaction(),
      }, ctx.signal);
    }

    inputs.push(input);
    grid.append(el("div", { class: "hph-axis-cell" }, tag, input));
  }

  controlEl.append(grid);

  const lockBtn = schema.lockable
    ? iconBtn("hph-lock-btn", LOCK_ICON, {
        "aria-pressed": "false",
        "aria-label": `Lock ${ctx.label} axes`,
        title: "Lock uniform scale",
      })
    : undefined;
  if (lockBtn) {
    lockBtn.addEventListener(
      "click",
      () => {
        if (disabled) return;
        locked = !locked;
        lockBtn.setAttribute("aria-pressed", String(locked));
      },
      { signal: ctx.signal },
    );
    controlEl.append(lockBtn);
  }

  const toggleBtn =
    opts.hasDrawer && drawerEl
      ? iconBtn("hph-pad-toggle", opts.padIcon ?? PAD_ICON, {
          "aria-expanded": "false",
          "aria-controls": drawerEl.id,
          "aria-label": `Toggle ${ctx.label} pad`,
          title: "Toggle pad",
        })
      : undefined;
  if (toggleBtn && drawerEl) {
    toggleBtn.addEventListener(
      "click",
      () => {
        if (disabled) return;
        expanded = !expanded;
        drawerEl.hidden = !expanded;
        toggleBtn.setAttribute("aria-expanded", String(expanded));
        if (expanded) drawerEl.scrollIntoView?.({ block: "nearest" });
      },
      { signal: ctx.signal },
    );
    controlEl.append(toggleBtn);
  }

  const setDisabled = (next: boolean) => {
    disabled = next;
    for (const inp of inputs) inp.disabled = next;
    if (lockBtn) lockBtn.disabled = next;
    if (toggleBtn) toggleBtn.disabled = next;
    opts.onDisabled?.(next);
  };
  if (disabled) setDisabled(true);

  const sync = (value: unknown) => {
    current = normalizeIfNeeded(readVec(value, dim));
    renderInputs();
  };

  return {
    el: row,
    drawerEl,
    mins,
    maxs,
    step,
    precision,
    getCurrent: () => current,
    isDisabled: () => disabled,
    applyNums,
    sync,
    setDisabled,
  };
}

export function createVec2Control(ctx: ControlContext<Vec2Like>, schema: Vec2Schema): ControlView {
  const hasPad = schema.pad !== false;
  const minX = axisBound(schema.min, 0);
  const maxX = axisBound(schema.max, 0);
  const minY = axisBound(schema.min, 1);
  const maxY = axisBound(schema.max, 1);
  const hasBounds = minX !== undefined && maxX !== undefined && maxX > minX && minY !== undefined && maxY !== undefined && maxY > minY;
  const isJoystick = Boolean(schema.joystick) || !hasBounds;
  const invertY = Boolean(schema.invertY);
  const fmt = (n: number) => formatNumber(n, schema.precision ?? 2);

  let pad: HTMLDivElement | undefined;
  let puck: HTMLDivElement | undefined;
  let readout: HTMLDivElement | undefined;
  let dragging = false;

  const updatePad = (nums: readonly number[]) => {
    if (!puck || !readout) return;
    if (!isJoystick && hasBounds) {
      const u = clamp((nums[0] - minX) / (maxX - minX), 0, 1);
      const vy = clamp((nums[1] - minY) / (maxY - minY), 0, 1);
      const v = invertY ? vy : 1 - vy;
      puck.style.left = `${u * 100}%`;
      puck.style.top = `${v * 100}%`;
    } else if (!dragging) {
      puck.style.left = "50%";
      puck.style.top = "50%";
    }
    readout.textContent = `(${fmt(nums[0])}, ${fmt(nums[1])})`;
  };

  const core = createVecCore<Vec2Like>(ctx, 2, schema, {
    type: "vec2",
    padIcon: PAD_ICON,
    hasDrawer: hasPad,
    onSync: updatePad,
    onDisabled(next) {
      if (!pad) return;
      pad.tabIndex = next ? -1 : 0;
      pad.setAttribute("aria-disabled", String(next));
    },
  });

  if (hasPad && core.drawerEl) {
    const ox = hasBounds && minX <= 0 && maxX >= 0 ? ((0 - minX) / (maxX - minX)) * 100 : 50;
    const oyRaw = hasBounds && minY <= 0 && maxY >= 0 ? (0 - minY) / (maxY - minY) : 0.5;
    const oy = (invertY ? oyRaw : 1 - oyRaw) * 100;
    const gridSvg = svgEl(
      "svg",
      { class: "hph-xypad-canvas", viewBox: "0 0 100 100", preserveAspectRatio: "none", "aria-hidden": "true" },
      ...[25, 50, 75].flatMap((p) => [
        svgEl("line", { x1: p, y1: 0, x2: p, y2: 100, stroke: "currentColor", "stroke-opacity": 0.08, "stroke-width": 1 }),
        svgEl("line", { x1: 0, y1: p, x2: 100, y2: p, stroke: "currentColor", "stroke-opacity": 0.08, "stroke-width": 1 }),
      ]),
      svgEl("line", { x1: ox, y1: 0, x2: ox, y2: 100, stroke: "currentColor", "stroke-opacity": 0.28, "stroke-width": 1 }),
      svgEl("line", { x1: 0, y1: oy, x2: 100, y2: oy, stroke: "currentColor", "stroke-opacity": 0.28, "stroke-width": 1 }),
    );
    puck = el("div", { class: "hph-xypad-puck", style: "left:50%;top:50%" });
    const padReadoutId = `${ctx.id}-pad-readout`;
    readout = el("div", { class: "hph-xypad-readout", id: padReadoutId });
    pad = el(
      "div",
      {
        class: "hph-xypad",
        tabindex: core.isDisabled() ? "-1" : "0",
        role: "application",
        "aria-roledescription": "2D pad",
        "aria-label": `${ctx.label} 2D pad`,
        "aria-describedby": padReadoutId,
        "aria-disabled": core.isDisabled() ? "true" : undefined,
      },
      gridSvg,
      puck,
    );
    core.drawerEl.append(pad, readout);
    updatePad(core.getCurrent());

    const mapBounded = (x: number, y: number, w: number, h: number): [number, number] => {
      const u = clamp(x / Math.max(1, w), 0, 1);
      const v = clamp(y / Math.max(1, h), 0, 1);
      const ny = invertY ? v : 1 - v;
      return [minX! + u * (maxX! - minX!), minY! + ny * (maxY! - minY!)];
    };

    let dragStart: number[] = [0, 0];
    pointerDrag(
      pad,
      {
        onStart(info) {
          if (core.isDisabled()) return false;
          dragging = true;
          dragStart = core.getCurrent().slice();
          if (puck) puck.style.transition = "none";
          pad!.focus({ preventScroll: true });
          ctx.beginTransaction();
          if (!isJoystick && hasBounds) {
            core.applyNums(mapBounded(info.x, info.y, info.rect.width, info.rect.height), false);
          }
        },
        onMove(info) {
          const w = Math.max(1, info.rect.width);
          const h = Math.max(1, info.rect.height);
          if (!isJoystick && hasBounds) {
            core.applyNums(mapBounded(info.x, info.y, w, h), false);
            return;
          }
          const mult = info.shiftKey ? 0.1 : info.altKey ? 10 : 1;
          const sx = hasBounds ? (maxX - minX) * 0.5 : core.step * 100;
          const sy = hasBounds ? (maxY - minY) * 0.5 : core.step * 100;
          const dx = info.dx / (w * 0.5);
          const dy = (invertY ? 1 : -1) * (info.dy / (h * 0.5));
          if (puck) {
            puck.style.left = `${50 + clamp(info.dx / w, -0.45, 0.45) * 100}%`;
            puck.style.top = `${50 + clamp(info.dy / h, -0.45, 0.45) * 100}%`;
          }
          core.applyNums([dragStart[0] + dx * sx * mult, dragStart[1] + dy * sy * mult], false);
        },
        onEnd() {
          dragging = false;
          if (isJoystick && puck) {
            puck.style.transition = "left .18s cubic-bezier(.22,1,.36,1), top .18s cubic-bezier(.22,1,.36,1)";
            puck.style.left = "50%";
            puck.style.top = "50%";
          }
          ctx.commitTransaction();
        },
      },
      ctx.signal,
    );

    pad.addEventListener(
      "keydown",
      (e) => {
        if (core.isDisabled()) return;
        const delta = core.step * (e.shiftKey ? 0.1 : e.altKey ? 10 : 1);
        const cur = core.getCurrent();
        if (e.key === "ArrowLeft") core.applyNums([cur[0] - delta, cur[1]], true);
        else if (e.key === "ArrowRight") core.applyNums([cur[0] + delta, cur[1]], true);
        else if (e.key === "ArrowUp") core.applyNums([cur[0], cur[1] + (invertY ? -delta : delta)], true);
        else if (e.key === "ArrowDown") core.applyNums([cur[0], cur[1] + (invertY ? delta : -delta)], true);
        else if (e.key === "Home") {
          if (!isJoystick && hasBounds) core.applyNums([(minX + maxX) / 2, (minY + maxY) / 2], true);
          else ctx.reset();
        } else return;
        e.preventDefault();
        ctx.announce(`${ctx.label} ${readout?.textContent ?? ""}`);
      },
      { signal: ctx.signal },
    );
  }

  return { el: core.el, sync: core.sync, setDisabled: core.setDisabled };
}

export function createVec3Control(ctx: ControlContext<Vec3Like>, schema: Vec3Schema): ControlView {
  const hasSphere = Boolean(schema.normalize || schema.pad);
  const fmt = (n: number) => formatNumber(n, schema.precision ?? 2);

  let sphere: HTMLDivElement | undefined;
  let arrow: SVGLineElement | undefined;
  let tip: SVGCircleElement | undefined;
  let readout: HTMLDivElement | undefined;

  const updateSphere = (nums: readonly number[]) => {
    if (!arrow || !tip || !readout) return;
    const d = normalizeVec(nums, [0, 1, 0]);
    const px = 50 + d[0] * 42;
    const py = 50 - d[1] * 42;
    const back = d[2] < 0;
    arrow.setAttribute("x2", px.toFixed(2));
    arrow.setAttribute("y2", py.toFixed(2));
    arrow.setAttribute("stroke-opacity", back ? "0.5" : "1");
    if (back) arrow.setAttribute("stroke-dasharray", "3 3");
    else arrow.removeAttribute("stroke-dasharray");
    tip.setAttribute("cx", px.toFixed(2));
    tip.setAttribute("cy", py.toFixed(2));
    tip.setAttribute("fill", back ? "var(--hph-bg-input)" : "var(--hph-accent)");
    tip.setAttribute("opacity", back ? "0.7" : "1");
    readout.textContent = `(${fmt(nums[0])}, ${fmt(nums[1])}, ${fmt(nums[2])})`;
  };

  const core = createVecCore<Vec3Like>(ctx, 3, schema, {
    type: "vec3",
    fallbackNorm: [0, 1, 0],
    padIcon: SPHERE_ICON,
    hasDrawer: hasSphere,
    onSync: updateSphere,
    onDisabled(next) {
      if (!sphere) return;
      sphere.tabIndex = next ? -1 : 0;
      sphere.setAttribute("aria-disabled", String(next));
    },
  });

  if (hasSphere && core.drawerEl) {
    const gradId = uid("hph-sph");
    const grad = svgEl(
      "radialGradient",
      { id: gradId, cx: "36%", cy: "32%", r: "68%" },
      svgEl("stop", { offset: "0%", "stop-color": "#fff", "stop-opacity": 0.16 }),
      svgEl("stop", { offset: "65%", "stop-color": "#fff", "stop-opacity": 0.02 }),
      svgEl("stop", { offset: "100%", "stop-color": "#000", "stop-opacity": 0.28 }),
    );
    arrow = svgEl("line", {
      x1: 50,
      y1: 50,
      x2: 50,
      y2: 8,
      stroke: "var(--hph-accent)",
      "stroke-width": 2.2,
      "stroke-linecap": "round",
    });
    tip = svgEl("circle", {
      cx: 50,
      cy: 8,
      r: 4.5,
      fill: "var(--hph-accent)",
      stroke: "var(--hph-text)",
      "stroke-width": 1.2,
    });
    const svg = svgEl(
      "svg",
      { class: "hph-xypad-canvas", viewBox: "0 0 100 100", "aria-hidden": "true" },
      svgEl("defs", {}, grad),
      svgEl("circle", { cx: 50, cy: 50, r: 44, fill: `url(#${gradId})`, stroke: "currentColor", "stroke-opacity": 0.24, "stroke-width": 1 }),
      svgEl("ellipse", { cx: 50, cy: 50, rx: 44, ry: 15, fill: "none", stroke: "currentColor", "stroke-opacity": 0.14, "stroke-width": 1 }),
      svgEl("ellipse", { cx: 50, cy: 50, rx: 15, ry: 44, fill: "none", stroke: "currentColor", "stroke-opacity": 0.14, "stroke-width": 1 }),
      svgEl("line", { x1: 6, y1: 50, x2: 94, y2: 50, stroke: "currentColor", "stroke-opacity": 0.12, "stroke-width": 1 }),
      svgEl("line", { x1: 50, y1: 6, x2: 50, y2: 94, stroke: "currentColor", "stroke-opacity": 0.12, "stroke-width": 1 }),
      svgEl("circle", { cx: 50, cy: 50, r: 2, fill: "currentColor", "fill-opacity": 0.45 }),
      arrow,
      tip,
    );
    const sphereReadoutId = `${ctx.id}-sphere-readout`;
    readout = el("div", { class: "hph-xypad-readout", id: sphereReadoutId });
    sphere = el(
      "div",
      {
        class: "hph-sphere-pad",
        tabindex: core.isDisabled() ? "-1" : "0",
        role: "application",
        "aria-roledescription": "3D direction sphere",
        "aria-label": `${ctx.label} 3D direction sphere`,
        "aria-describedby": sphereReadoutId,
        "aria-disabled": core.isDisabled() ? "true" : undefined,
      },
      svg,
    );
    core.drawerEl.append(sphere, readout);
    updateSphere(core.getCurrent());

    let dragMag = 1;
    const applyPointer = (x: number, y: number, w: number, h: number, alt: boolean) => {
      const rPx = Math.max(1, Math.min(w, h) * 0.44);
      const u = (x - w * 0.5) / rPx;
      const v = -(y - h * 0.5) / rPx;
      const r2 = u * u + v * v;
      let dir: number[];
      if (r2 <= 1) {
        const z = Math.sqrt(Math.max(0, 1 - r2));
        dir = [u, v, alt ? -z : z];
      } else {
        const r = Math.sqrt(r2);
        const theta = Math.min(Math.PI, r * (Math.PI / 2));
        const s = Math.sin(theta);
        dir = [(u / r) * s, (v / r) * s, Math.cos(theta)];
      }
      const n = normalizeVec(dir, [0, 1, 0]);
      const mag = schema.normalize ? 1 : dragMag;
      core.applyNums([n[0] * mag, n[1] * mag, n[2] * mag], false);
    };

    pointerDrag(
      sphere,
      {
        onStart(info) {
          if (core.isDisabled()) return false;
          const cur = core.getCurrent();
          dragMag = schema.normalize ? 1 : Math.hypot(cur[0], cur[1], cur[2]) || 1;
          sphere!.focus({ preventScroll: true });
          ctx.beginTransaction();
          applyPointer(info.x, info.y, info.rect.width, info.rect.height, info.altKey);
        },
        onMove(info) {
          applyPointer(info.x, info.y, info.rect.width, info.rect.height, info.altKey);
        },
        onEnd() {
          ctx.commitTransaction();
        },
      },
      ctx.signal,
    );

    sphere.addEventListener(
      "keydown",
      (e) => {
        if (core.isDisabled()) return;
        const stepRad = ((e.shiftKey ? 2 : 10) * Math.PI) / 180;
        const cur = core.getCurrent();
        const mag = schema.normalize ? 1 : Math.hypot(cur[0], cur[1], cur[2]) || 1;
        const d = normalizeVec(cur, [0, 1, 0]);
        let az = Math.atan2(d[0], d[2]);
        let elev = Math.asin(clamp(d[1], -1, 1));
        if (e.key === "ArrowLeft") az -= stepRad;
        else if (e.key === "ArrowRight") az += stepRad;
        else if (e.key === "ArrowUp") elev = clamp(elev + stepRad, -Math.PI / 2, Math.PI / 2);
        else if (e.key === "ArrowDown") elev = clamp(elev - stepRad, -Math.PI / 2, Math.PI / 2);
        else if (e.key === "Home") {
          ctx.reset();
          e.preventDefault();
          return;
        } else return;
        const ce = Math.cos(elev);
        const n = normalizeVec([Math.sin(az) * ce, Math.sin(elev), Math.cos(az) * ce], [0, 1, 0]);
        core.applyNums([n[0] * mag, n[1] * mag, n[2] * mag], true);
        e.preventDefault();
        ctx.announce(`${ctx.label} ${readout?.textContent ?? ""}`);
      },
      { signal: ctx.signal },
    );
  }

  return { el: core.el, sync: core.sync, setDisabled: core.setDisabled };
}

export function createVec4Control(ctx: ControlContext<Vec4Like>, schema: Vec4Schema): ControlView {
  const core = createVecCore<Vec4Like>(ctx, 4, schema, {
    type: "vec4",
    fallbackNorm: [0, 0, 0, 1],
  });
  return { el: core.el, sync: core.sync, setDisabled: core.setDisabled };
}
