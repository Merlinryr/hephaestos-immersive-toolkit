import { createRow, el, pointerDrag, scrub } from "../dom.ts";
import { clamp, formatNumber, fromLogNorm, snapStep, toLogNorm } from "../infer.ts";
import type {
  ButtonOptions,
  CheckboxSchema,
  ControlContext,
  ControlView,
  NumberSchema,
  RangeLike,
  RangeSchema,
  TextSchema,
  ToggleSchema,
} from "../types.ts";

const KEY_DIR: Record<string, number> = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -10, PageUp: 10 };
const modMult = (e: { shiftKey: boolean; altKey: boolean }) => (e.shiftKey ? 0.1 : e.altKey ? 10 : 1);

// Arrow/Page keys → signed step multiplier, Home/End → bound, else null.
function sliderKey(e: KeyboardEvent): number | "min" | "max" | null {
  if (e.key === "Home") return "min";
  if (e.key === "End") return "max";
  const dir = KEY_DIR[e.key];
  return dir === undefined ? null : dir * modMult(e);
}

function numBox(
  attrs: { id?: string; "aria-label"?: string },
  unit: string | undefined,
  text: () => string,
  apply: (n: number, commit: boolean) => void,
  signal: AbortSignal,
) {
  const input = el("input", { type: "number", class: "hph-num-input", step: "any", inputmode: "decimal", ...attrs });
  const box = el("div", { class: "hph-num-box" }, input, unit && el("span", { class: "hph-unit" }, unit));
  const parse = () => (input.value.trim() ? Number(input.value) : NaN);
  const commit = () => {
    const n = parse();
    if (Number.isFinite(n)) apply(n, true);
    else if (dirty && Number.isFinite(before)) apply(before, true);
    dirty = false;
    input.value = text();
  };
  // Typed text survives syncs until committed or reverted; a focused-but-clean input still updates (reset, undo).
  let dirty = false;
  let before = NaN;
  input.addEventListener("input", () => {
    if (!dirty) before = Number(text());
    dirty = true;
    const n = parse();
    if (Number.isFinite(n)) apply(n, false);
  }, { signal });
  input.addEventListener("change", commit, { signal });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") commit();
    else if (e.key === "Escape") {
      if (dirty && Number.isFinite(before)) apply(before, true);
      dirty = false;
      input.value = text();
    }
  }, { signal });
  const sync = () => {
    if (!dirty) input.value = text();
  };
  return { box, input, sync };
}

export function createNumberControl(ctx: ControlContext<number>, schema: NumberSchema): ControlView {
  const lo = Number.isFinite(schema.min) ? schema.min! : -Infinity;
  const hi = Number.isFinite(schema.max) ? schema.max! : Infinity;
  const bounded = schema.slider !== false && lo < hi && Number.isFinite(lo) && Number.isFinite(hi);
  const log = bounded && schema.scale === "log" && lo > 0;
  const step = schema.step ?? (bounded ? (hi - lo) / 100 : 1);
  const toT = (v: number) => (log ? toLogNorm(v, lo, hi) : clamp((v - lo) / (hi - lo), 0, 1));
  const fromT = (t: number) => (log ? fromLogNorm(t, lo, hi) : lo + (hi - lo) * clamp(t, 0, 1));
  // Fine moves snap at step/10 so they are not rounded away.
  const fit = (v: number, mult = 1) =>
    clamp(log ? v : snapStep(v, schema.step && schema.step * Math.min(1, mult), Number.isFinite(lo) ? lo : 0), lo, hi);
  const fmt = (v: number) => formatNumber(v, schema.precision);
  const suffix = schema.unit ? ` ${schema.unit}` : "";
  let disabled = !!schema.disabled;

  const { row, labelEl, controlEl } = createRow(ctx as ControlContext, { type: "number", scrub: true });
  const num = numBox({ id: ctx.id }, schema.unit, () => fmt(ctx.get()), (n, c) => apply(fit(n), c), ctx.signal);

  const fill = el("div", { class: "hph-slider-fill" });
  const thumb = el("div", { class: "hph-slider-thumb" });
  const track = el("div", {
    class: "hph-slider-track",
    role: "slider",
    tabindex: 0,
    "aria-labelledby": `${ctx.id}-label`,
    "aria-valuemin": lo,
    "aria-valuemax": hi,
  }, fill, thumb);
  const steppers = [-1, 1].map((dir) => {
    const b = el("button", {
      type: "button",
      class: "hph-stepper-btn",
      tabindex: -1,
      "aria-label": `${dir < 0 ? "Decrease" : "Increase"} ${ctx.label}`,
    }, dir < 0 ? "−" : "+");
    b.addEventListener("click", (e) => !disabled && nudge(dir * modMult(e)), { signal: ctx.signal });
    return b;
  });

  if (bounded) controlEl.append(el("div", { class: "hph-slider-wrap" }, track, num.box));
  else {
    num.box.prepend(steppers[0]);
    num.box.append(steppers[1]);
    controlEl.append(num.box);
  }

  const sync = (value: unknown) => {
    const v = value as number;
    num.sync();
    if (!bounded) return;
    const pct = `${toT(v) * 100}%`;
    fill.style.width = pct;
    thumb.style.left = pct;
    track.setAttribute("aria-valuenow", String(v));
    track.setAttribute("aria-valuetext", fmt(v) + suffix);
  };
  const apply = (v: number, commit = true) => {
    ctx.set(v, { commit });
    sync(ctx.get());
  };
  const nudge = (mult: number) => {
    const v = ctx.get();
    apply(log ? fit(fromT(toT(v) + mult * 0.01)) : fit(v + mult * step, Math.abs(mult)));
  };

  if (bounded) {
    pointerDrag(track, {
      onStart(info) {
        if (disabled) return false;
        ctx.beginTransaction();
        apply(fit(fromT(info.x / info.rect.width)), false);
      },
      onMove: (info) => apply(fit(fromT(info.x / info.rect.width), modMult(info)), false),
      onEnd: () => ctx.commitTransaction(),
    }, ctx.signal);
    track.addEventListener("keydown", (e) => {
      const k = sliderKey(e);
      if (k === null || disabled) return;
      e.preventDefault();
      if (k === "min") apply(lo);
      else if (k === "max") apply(hi);
      else nudge(k);
    }, { signal: ctx.signal });
  }

  // Scrub accumulates raw position so fine drags are not snapped away between moves.
  let pos = 0;
  for (const target of [labelEl, num.input]) {
    scrub(target, {
      disabled: () => disabled,
      start() {
        ctx.beginTransaction();
        pos = bounded ? toT(ctx.get()) : ctx.get();
      },
      move(dx, mult) {
        pos = clamp(pos + dx * (bounded ? 1 / 200 : step) * mult, bounded ? 0 : lo, bounded ? 1 : hi);
        apply(fit(bounded ? fromT(pos) : pos, mult), false);
      },
      end: () => ctx.commitTransaction(),
    }, ctx.signal);
  }

  const setDisabled = (d: boolean) => {
    disabled = d;
    num.input.disabled = d;
    for (const b of steppers) b.disabled = d;
    track.tabIndex = d ? -1 : 0;
    track.setAttribute("aria-disabled", String(d));
  };
  setDisabled(disabled);
  sync(ctx.get());
  return { el: row, sync, setDisabled };
}

export function createRangeControl(ctx: ControlContext<RangeLike>, schema: RangeSchema): ControlView {
  const { min, max, unit } = schema;
  const gap = Math.max(0, schema.minGap ?? 0);
  const step = schema.step ?? (max - min) / 100;
  const tuple = Array.isArray(ctx.initialValue);
  const read = (v: RangeLike): [number, number] => (Array.isArray(v) ? [v[0], v[1]] : [v.min, v.max]);
  const fmt = (n: number) => formatNumber(n, schema.precision);
  const pct = (n: number) => clamp((n - min) / (max - min || 1), 0, 1) * 100;
  const names = ["minimum", "maximum"] as const;
  let disabled = !!schema.disabled;

  const { row, controlEl } = createRow(ctx as ControlContext, { type: "range", stacked: true });
  const fill = el("div", { class: "hph-range-fill" });
  const thumbs = names.map((name) =>
    el("div", { class: "hph-slider-thumb", role: "slider", tabindex: 0, "aria-label": `${ctx.label} ${name}` }),
  );
  const track = el("div", { class: "hph-range-track" }, fill, ...thumbs);
  const boxes = names.map((name, i) =>
    numBox({ id: i ? `${ctx.id}-max` : ctx.id, "aria-label": `${ctx.label} ${name}` }, unit, () => fmt(read(ctx.get())[i]), (n, c) => setEnd(i, n, c), ctx.signal),
  );
  controlEl.append(el("div", { class: "hph-slider-wrap" }, track), el("div", { class: "hph-range-inputs" }, ...boxes.map((b) => b.box)));

  const sync = (value: unknown) => {
    const [a, b] = read(value as RangeLike);
    fill.style.left = `${pct(a)}%`;
    fill.style.width = `${pct(b) - pct(a)}%`;
    [a, b].forEach((v, i) => {
      const t = thumbs[i];
      t.style.left = `${pct(v)}%`;
      t.setAttribute("aria-valuemin", String(i ? a + gap : min));
      t.setAttribute("aria-valuemax", String(i ? max : b - gap));
      t.setAttribute("aria-valuenow", String(v));
      t.setAttribute("aria-valuetext", fmt(v) + (unit ? ` ${unit}` : ""));
      boxes[i].sync();
    });
  };
  const setEnd = (i: number, n: number, commit = true, mult = 1) => {
    const [a, b] = read(ctx.get());
    const v = snapStep(n, schema.step && schema.step * Math.min(1, mult), min);
    const next: [number, number] = i ? [a, clamp(v, Math.min(max, a + gap), max)] : [clamp(v, min, Math.max(min, b - gap)), b];
    ctx.set(tuple ? next : { min: next[0], max: next[1] }, { commit });
    sync(ctx.get());
  };

  boxes.forEach((box, i) => {
    let pos = 0;
    scrub(box.input, {
      disabled: () => disabled,
      start() {
        ctx.beginTransaction();
        pos = read(ctx.get())[i];
      },
      move(dx, mult) {
        pos = clamp(pos + dx * step * mult, min, max);
        setEnd(i, pos, false, mult);
      },
      end: () => ctx.commitTransaction(),
    }, ctx.signal);
  });

  let active = 0;
  const valueAt = (x: number, w: number) => min + (max - min) * clamp(x / w, 0, 1);
  pointerDrag(track, {
    onStart(info) {
      if (disabled) return false;
      info.event.preventDefault();
      const v = valueAt(info.x, info.rect.width);
      const [a, b] = read(ctx.get());
      const da = Math.abs(v - a), db = Math.abs(v - b);
      active = da < db || (da === db && v < a) ? 0 : 1;
      thumbs[active].focus();
      ctx.beginTransaction();
      setEnd(active, v, false);
    },
    onMove: (info) => setEnd(active, valueAt(info.x, info.rect.width), false, modMult(info)),
    onEnd: () => ctx.commitTransaction(),
  }, ctx.signal);

  thumbs.forEach((t, i) =>
    t.addEventListener("keydown", (e) => {
      const k = sliderKey(e);
      if (k === null || disabled) return;
      e.preventDefault();
      setEnd(i, k === "min" ? min : k === "max" ? max : read(ctx.get())[i] + k * step, true, Math.abs(+k || 1));
    }, { signal: ctx.signal }),
  );

  const setDisabled = (d: boolean) => {
    disabled = d;
    for (const t of thumbs) {
      t.tabIndex = d ? -1 : 0;
      t.setAttribute("aria-disabled", String(d));
    }
    for (const b of boxes) b.input.disabled = d;
  };
  setDisabled(disabled);
  sync(ctx.get());
  return { el: row, sync, setDisabled };
}

export function createToggleControl(ctx: ControlContext<boolean>, schema: ToggleSchema): ControlView {
  const { row, controlEl } = createRow(ctx as ControlContext, { type: "toggle" });
  const btn = el("button", {
    type: "button",
    role: "switch",
    id: ctx.id,
    class: "hph-switch",
    "aria-labelledby": `${ctx.id}-label`,
  }, el("span", { class: "hph-switch-thumb" }));
  const text = schema.onLabel || schema.offLabel ? el("span", { class: "hph-switch-text", "aria-hidden": "true" }) : null;
  controlEl.append(btn, ...(text ? [text] : []));
  const sync = (value: unknown) => {
    btn.setAttribute("aria-checked", String(!!value));
    if (text) text.textContent = (value ? schema.onLabel : schema.offLabel) ?? "";
  };
  btn.addEventListener("click", () => {
    ctx.set(!ctx.get(), { commit: true });
    sync(ctx.get());
  }, { signal: ctx.signal });
  const setDisabled = (d: boolean) => (btn.disabled = d);
  setDisabled(!!schema.disabled);
  sync(ctx.get());
  return { el: row, sync, setDisabled };
}

export function createCheckboxControl(ctx: ControlContext<boolean>, schema: CheckboxSchema): ControlView {
  const { row, controlEl } = createRow(ctx as ControlContext, { type: "checkbox" });
  const box = el("input", { type: "checkbox", id: ctx.id, class: "hph-checkbox" });
  controlEl.append(el("div", { class: "hph-checkbox-wrap" }, box));
  const sync = (value: unknown) => (box.checked = !!value);
  box.addEventListener("change", () => {
    ctx.set(box.checked, { commit: true });
    sync(ctx.get());
  }, { signal: ctx.signal });
  const setDisabled = (d: boolean) => (box.disabled = d);
  setDisabled(!!schema.disabled);
  sync(ctx.get());
  return { el: row, sync, setDisabled };
}

export function createTextControl(ctx: ControlContext<string>, schema: TextSchema): ControlView {
  const { row, controlEl } = createRow(ctx as ControlContext, { type: "text", stacked: schema.multiline });
  const attrs = { id: ctx.id, placeholder: schema.placeholder, maxlength: schema.maxLength, readonly: schema.readonly };
  const input = schema.multiline
    ? el("textarea", { ...attrs, class: "hph-textarea" })
    : el("input", { ...attrs, type: "text", class: "hph-text-input" });
  controlEl.append(input);
  let dirty = false;
  let before = "";
  const sync = (value: unknown) => {
    if (!dirty) input.value = String(value ?? "");
  };
  const commit = () => {
    dirty = false;
    ctx.set(input.value, { commit: true });
  };
  input.addEventListener("input", () => {
    if (!dirty) before = String(ctx.get() ?? "");
    dirty = true;
    ctx.set(input.value, { commit: false });
  }, { signal: ctx.signal });
  input.addEventListener("change", commit, { signal: ctx.signal });
  input.addEventListener("keydown", (e) => {
    const k = (e as KeyboardEvent).key;
    if (k === "Escape") {
      if (dirty) ctx.set(before, { commit: true });
      dirty = false;
      input.value = String(ctx.get() ?? "");
    }
    else if (k === "Enter" && !schema.multiline) commit();
  }, { signal: ctx.signal });
  const setDisabled = (d: boolean) => (input.disabled = d);
  setDisabled(!!schema.disabled);
  sync(ctx.get());
  return { el: row, sync, setDisabled };
}

export function createButtonRow(items: readonly ButtonOptions[], signal: AbortSignal): HTMLElement {
  return el("div", { class: "hph-btn-row" }, ...items.map((item) => {
    const variant = item.variant === "accent" || item.variant === "danger" ? ` hph-btn-${item.variant}` : "";
    const b = el("button", { type: "button", class: `hph-btn${variant}`, title: item.title, disabled: item.disabled }, item.label);
    b.addEventListener("click", () => item.onClick(), { signal });
    return b;
  }));
}

export function createSeparator(label?: string): HTMLElement {
  return el("div", { class: "hph-separator", role: "separator", "aria-label": label }, label);
}
