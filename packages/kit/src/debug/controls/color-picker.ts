import type { ColorRGBA, ColorSchema, ColorValue, ControlContext, ControlView } from "../types.ts";
import {
  detectColorFormat,
  formatColor,
  hasAlphaFormat,
  hslaToRgba,
  hsvaToRgba,
  isColorString,
  isLightColor,
  parseColor,
  rgbaToHsla,
  rgbaToHsva,
  toHex,
} from "../color.ts";
import { clamp, formatNumber } from "../infer.ts";
import { bindRovingTabindex, createRow, el, pointerDrag, svgEl } from "../dom.ts";

type ColorMode = "hex" | "rgb" | "hsl" | "float";
type EyeDropperCtor = new () => { open(): Promise<{ sRGBHex: string }> };

const DEFAULT_SWATCHES = ["#f59e0b", "#ef4444", "#ec4899", "#8b5cf6", "#3b82f6", "#10b981", "#ffffff", "#111827"] as const;
const MODES: readonly { id: ColorMode; label: string }[] = [
  { id: "hex", label: "HEX" },
  { id: "rgb", label: "RGB" },
  { id: "hsl", label: "HSL" },
  { id: "float", label: "0..1" },
];

const rgbaClose = (a: ColorRGBA, b: ColorRGBA) =>
  Math.abs(a.r - b.r) < 1e-4 &&
  Math.abs(a.g - b.g) < 1e-4 &&
  Math.abs(a.b - b.b) < 1e-4 &&
  Math.abs(a.a - b.a) < 1e-4;

const rgbaCss = ({ r, g, b, a }: ColorRGBA) =>
  `rgba(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)}, ${formatNumber(a, 3)})`;

export function createColorControl(ctx: ControlContext<ColorValue>, schema: ColorSchema): ControlView {
  const targetFormat = schema.format ?? detectColorFormat(ctx.initialValue);
  const withAlpha = schema.alpha ?? hasAlphaFormat(targetFormat);
  const swatches = schema.swatches ?? DEFAULT_SWATCHES;
  const EyeDropperAPI =
    schema.eyedropper !== false ? (globalThis as { EyeDropper?: EyeDropperCtor }).EyeDropper : undefined;

  const initialRgba = parseColor(ctx.initialValue, targetFormat);
  if (!withAlpha) initialRgba.a = 1;
  let rgba: ColorRGBA = { ...initialRgba };
  let hsva = rgbaToHsva(rgba);
  let mode: ColorMode = "hex";
  let disabled = !!schema.disabled;
  let open = false;

  const { row, controlEl, drawerEl } = createRow(ctx as ControlContext, { type: "color", drawer: true });
  const drawer = drawerEl!;
  const drawerId = `${ctx.id}-panel`;
  drawer.id = drawerId;

  const swatchFill = el("span", { class: "hph-swatch-fill" });
  const swatchBtn = el(
    "button",
    {
      class: "hph-swatch-btn",
      type: "button",
      "aria-expanded": "false",
      "aria-controls": drawerId,
      "aria-label": `Toggle color picker for ${ctx.label}`,
    },
    swatchFill,
  );
  const hexInput = el("input", {
    class: "hph-color-hex",
    type: "text",
    id: ctx.id,
    "aria-labelledby": `${ctx.id}-label`,
    spellcheck: "false",
    autocomplete: "off",
  });
  const colorRow = el("div", { class: "hph-color-row" }, swatchBtn, hexInput);

  let eyedropperBtn: HTMLButtonElement | undefined;
  if (typeof EyeDropperAPI === "function") {
    const icon = svgEl(
      "svg",
      { width: 15, height: 15, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": 1.6, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" },
      svgEl("path", { d: "M19 3a2.83 2.83 0 0 1 0 4l-2.5 2.5L14.5 7.5 17 5a2.83 2.83 0 0 1 2-2Z" }),
      svgEl("path", { d: "M14.5 7.5 6 16l-2 4 4-2 8.5-8.5" }),
    );
    eyedropperBtn = el(
      "button",
      { class: "hph-icon-btn", type: "button", "aria-label": `Pick ${ctx.label} from screen`, title: "Pick color from screen" },
      icon,
    );
    colorRow.append(eyedropperBtn);
  }
  controlEl.append(colorRow);

  const svCursor = el("div", { class: "hph-color-sv-cursor" });
  const svArea = el(
    "div",
    {
      class: "hph-color-sv",
      role: "slider",
      tabindex: "0",
      "aria-valuemin": "0",
      "aria-valuemax": "100",
      "aria-valuenow": "0",
      "aria-label": `${ctx.label} saturation and brightness`,
    },
    svCursor,
  );

  const hueThumb = el("div", { class: "hph-color-thumb" });
  const hueBar = el(
    "div",
    {
      class: "hph-color-bar hph-color-hue",
      role: "slider",
      tabindex: "0",
      "aria-valuemin": "0",
      "aria-valuemax": "360",
      "aria-label": `${ctx.label} hue`,
    },
    hueThumb,
  );

  let alphaFill: HTMLDivElement | undefined;
  let alphaThumb: HTMLDivElement | undefined;
  let alphaBar: HTMLDivElement | undefined;
  if (withAlpha) {
    alphaFill = el("div");
    alphaFill.style.cssText = "position:absolute;inset:0;border-radius:inherit;pointer-events:none";
    alphaThumb = el("div", { class: "hph-color-thumb" });
    alphaBar = el(
      "div",
      {
        class: "hph-color-bar hph-color-alpha",
        role: "slider",
        tabindex: "0",
        "aria-valuemin": "0",
        "aria-valuemax": "100",
        "aria-label": `${ctx.label} alpha`,
      },
      alphaFill,
      alphaThumb,
    );
  }

  const modeButtons = MODES.map((m) =>
    el(
      "button",
      {
        class: "hph-seg-btn",
        type: "button",
        role: "radio",
        "aria-checked": m.id === mode ? "true" : "false",
        "data-mode": m.id,
      },
      m.label,
    ),
  );
  const modeBar = el("div", { class: "hph-segmented hph-color-modes", role: "radiogroup", "aria-label": `${ctx.label} color format` }, ...modeButtons);
  bindRovingTabindex(modeBar, "button", "horizontal", ctx.signal);
  const channelsEl = el("div", { class: "hph-color-channels" });
  const swatchButtons = swatches.map((hex) => {
    const chip = el("button", {
      class: "hph-swatch-chip",
      type: "button",
      "aria-label": `Set ${ctx.label} to ${hex}`,
      title: hex,
    });
    chip.style.backgroundColor = hex;
    return { hex, chip };
  });
  const swatchesEl = el("div", { class: "hph-color-swatches" }, ...swatchButtons.map((s) => s.chip));
  const panel = el("div", { class: "hph-color-panel" }, svArea, hueBar, alphaBar, modeBar, channelsEl, swatchesEl);
  drawer.append(panel);

  let channelInputs: { el: HTMLInputElement; read: () => string }[] = [];

  const setRgba = (next: ColorRGBA, keepHue = true) => {
    const clamped: ColorRGBA = {
      r: clamp(next.r, 0, 1),
      g: clamp(next.g, 0, 1),
      b: clamp(next.b, 0, 1),
      a: withAlpha ? clamp(next.a, 0, 1) : 1,
    };
    const nextHsva = rgbaToHsva(clamped);
    if (keepHue && (nextHsva.s === 0 || nextHsva.v === 0)) nextHsva.h = hsva.h;
    rgba = clamped;
    hsva = nextHsva;
  };

  const render = () => {
    const hex = toHex(rgba, withAlpha);
    const css = rgbaCss(rgba);
    swatchFill.style.backgroundColor = css;
    if (document.activeElement !== hexInput) hexInput.value = hex;

    svArea.style.backgroundColor = `hsl(${hsva.h}, 100%, 50%)`;
    svCursor.style.left = `${hsva.s * 100}%`;
    svCursor.style.top = `${(1 - hsva.v) * 100}%`;
    const light = isLightColor(rgba);
    svCursor.style.borderColor = light ? "#111" : "#fff";
    svCursor.style.boxShadow = light ? "0 0 0 1px rgba(255,255,255,.7)" : "0 0 0 1px rgba(0,0,0,.6)";
    svArea.setAttribute("aria-valuenow", String(Math.round(hsva.s * 100)));
    svArea.setAttribute("aria-valuetext", `S ${Math.round(hsva.s * 100)}% V ${Math.round(hsva.v * 100)}%`);

    const hueRounded = Math.round(hsva.h);
    hueThumb.style.left = `${(hsva.h / 360) * 100}%`;
    hueThumb.style.backgroundColor = `hsl(${hsva.h}, 100%, 50%)`;
    hueBar.setAttribute("aria-valuenow", String(hueRounded));
    hueBar.setAttribute("aria-valuetext", `${hueRounded}°`);

    if (alphaBar && alphaFill && alphaThumb) {
      const r8 = Math.round(rgba.r * 255), g8 = Math.round(rgba.g * 255), b8 = Math.round(rgba.b * 255);
      alphaFill.style.background = `linear-gradient(to right, rgba(${r8},${g8},${b8},0), rgb(${r8},${g8},${b8}))`;
      alphaThumb.style.left = `${rgba.a * 100}%`;
      alphaThumb.style.backgroundColor = css;
      const aPct = Math.round(rgba.a * 100);
      alphaBar.setAttribute("aria-valuenow", String(aPct));
      alphaBar.setAttribute("aria-valuetext", `${aPct}%`);
    }

    for (const c of channelInputs) {
      if (document.activeElement !== c.el) c.el.value = c.read();
    }
    for (const s of swatchButtons) s.chip.setAttribute("aria-pressed", String(rgbaClose(rgba, parseColor(s.hex))));
  };

  const emit = (commit = true) => {
    render();
    ctx.set(formatColor(rgba, targetFormat), { commit, source: "ui" });
  };

  const setFromHsva = (next: Partial<typeof hsva>, commit = true) => {
    hsva = {
      h: next.h !== undefined ? clamp(next.h, 0, 360) : hsva.h,
      s: next.s !== undefined ? clamp(next.s, 0, 1) : hsva.s,
      v: next.v !== undefined ? clamp(next.v, 0, 1) : hsva.v,
      a: withAlpha ? (next.a !== undefined ? clamp(next.a, 0, 1) : hsva.a) : 1,
    };
    rgba = hsvaToRgba(hsva);
    if (!withAlpha) rgba.a = 1;
    emit(commit);
  };

  const makeNumField = (
    axis: string,
    label: string,
    min: number,
    max: number,
    step: number,
    read: () => string,
    write: (n: number) => void,
  ) => {
    const input = el("input", {
      class: "hph-num-input",
      type: "number",
      min: String(min),
      max: String(max),
      step: String(step),
      "aria-label": `${ctx.label} ${label}`,
      disabled,
    });
    input.value = read();
    const apply = () => {
      const n = Number(input.value);
      if (!Number.isFinite(n)) {
        input.value = read();
        return;
      }
      write(clamp(n, min, max));
    };
    input.addEventListener("change", apply, { signal: ctx.signal });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        apply();
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        input.value = read();
      }
    }, { signal: ctx.signal });
    channelInputs.push({ el: input, read });
    return el("div", { class: "hph-axis-cell" }, el("span", { class: "hph-axis-tag", "data-axis": axis }, label), input);
  };

  const bindHex = (input: HTMLInputElement, stopEsc: boolean) => {
    let before: ColorRGBA | null = null;
    const read = () => toHex(rgba, withAlpha);
    const apply = (commit: boolean) => {
      const raw = input.value.trim();
      if (!isColorString(raw)) {
        if (commit) { input.value = read(); before = null; }
        return;
      }
      const parsed = parseColor(raw);
      if (!withAlpha) parsed.a = 1;
      if (commit) before = null;
      if (rgbaClose(parsed, rgba)) {
        if (commit) input.value = read();
        return;
      }
      setRgba(parsed, true);
      emit(commit);
    };
    input.addEventListener("input", () => { if (!before) before = { ...rgba }; apply(false); }, { signal: ctx.signal });
    input.addEventListener("change", () => apply(true), { signal: ctx.signal });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); apply(true); }
      else if (e.key === "Escape") {
        e.preventDefault();
        if (stopEsc) e.stopPropagation();
        if (before) { setRgba(before, true); emit(true); before = null; }
        input.value = read();
      }
    }, { signal: ctx.signal });
    return read;
  };

  const rebuildChannels = () => {
    channelInputs = [];
    channelsEl.replaceChildren();

    if (mode === "hex") {
      const input = el("input", {
        class: "hph-color-hex",
        type: "text",
        spellcheck: "false",
        autocomplete: "off",
        "aria-label": `${ctx.label} hex value`,
        disabled,
      });
      const read = bindHex(input, false);
      input.value = read();
      channelInputs.push({ el: input, read });
      channelsEl.append(input);
      return;
    }

    if (mode === "rgb") {
      channelsEl.append(
        makeNumField("x", "R", 0, 255, 1, () => String(Math.round(rgba.r * 255)), (v) => { setRgba({ ...rgba, r: v / 255 }); emit(true); }),
        makeNumField("y", "G", 0, 255, 1, () => String(Math.round(rgba.g * 255)), (v) => { setRgba({ ...rgba, g: v / 255 }); emit(true); }),
        makeNumField("z", "B", 0, 255, 1, () => String(Math.round(rgba.b * 255)), (v) => { setRgba({ ...rgba, b: v / 255 }); emit(true); }),
      );
    } else if (mode === "hsl") {
      const getHsl = () => {
        const c = rgbaToHsla(rgba);
        if (c.s === 0) c.h = hsva.h;
        return c;
      };
      const applyHsl = (patch: Partial<{ h: number; s: number; l: number }>) => {
        const cur = getHsl();
        const h = patch.h ?? cur.h;
        const s = patch.s ?? cur.s;
        const l = patch.l ?? cur.l;
        const next = hslaToRgba({ h, s, l, a: rgba.a });
        setRgba(next, false);
        hsva.h = h;
        emit(true);
      };
      channelsEl.append(
        makeNumField("x", "H", 0, 360, 1, () => String(Math.round(getHsl().h)), (v) => applyHsl({ h: v })),
        makeNumField("y", "S", 0, 100, 1, () => String(Math.round(getHsl().s * 100)), (v) => applyHsl({ s: v / 100 })),
        makeNumField("z", "L", 0, 100, 1, () => String(Math.round(getHsl().l * 100)), (v) => applyHsl({ l: v / 100 })),
      );
    } else {
      channelsEl.append(
        makeNumField("x", "R", 0, 1, 0.001, () => formatNumber(rgba.r, 3), (v) => { setRgba({ ...rgba, r: v }); emit(true); }),
        makeNumField("y", "G", 0, 1, 0.001, () => formatNumber(rgba.g, 3), (v) => { setRgba({ ...rgba, g: v }); emit(true); }),
        makeNumField("z", "B", 0, 1, 0.001, () => formatNumber(rgba.b, 3), (v) => { setRgba({ ...rgba, b: v }); emit(true); }),
      );
    }

    if (withAlpha) {
      const step = mode === "float" ? 0.001 : 0.01;
      const prec = mode === "float" ? 3 : 2;
      channelsEl.append(
        makeNumField("w", "A", 0, 1, step, () => formatNumber(rgba.a, prec), (v) => setFromHsva({ a: v }, true)),
      );
    }
  };

  const setOpen = (next: boolean) => {
    open = next && !disabled;
    drawer.hidden = !open;
    swatchBtn.setAttribute("aria-expanded", String(open));
    if (open) drawer.scrollIntoView?.({ block: "nearest" });
  };

  swatchBtn.addEventListener("click", () => setOpen(!open), { signal: ctx.signal });
  drawer.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && open) {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      swatchBtn.focus();
    }
  }, { signal: ctx.signal });
  document.addEventListener("click", (e) => {
    if (open && !row.contains(e.target as Node | null)) setOpen(false);
  }, { signal: ctx.signal });
  bindHex(hexInput, true);

  if (eyedropperBtn && EyeDropperAPI) {
    eyedropperBtn.addEventListener("click", () => {
      if (disabled) return;
      new EyeDropperAPI()
        .open()
        .then(({ sRGBHex }) => {
          if (ctx.signal.aborted || !isColorString(sRGBHex)) return;
          const picked = parseColor(sRGBHex);
          picked.a = withAlpha ? rgba.a : 1;
          setRgba(picked, true);
          emit(true);
        })
        .catch(() => {});
    }, { signal: ctx.signal });
  }

  pointerDrag(
    svArea,
    {
      onStart: (info) => {
        if (disabled || info.rect.width <= 0 || info.rect.height <= 0) return false;
        ctx.beginTransaction();
        setFromHsva({ s: info.x / info.rect.width, v: 1 - info.y / info.rect.height }, false);
      },
      onMove: (info) => {
        if (info.rect.width <= 0 || info.rect.height <= 0) return;
        setFromHsva({ s: info.x / info.rect.width, v: 1 - info.y / info.rect.height }, false);
      },
      onEnd: () => {
        ctx.commitTransaction();
      },
    },
    ctx.signal,
  );
  svArea.addEventListener("keydown", (e) => {
    if (disabled) return;
    const step = e.shiftKey ? 0.01 : 0.05;
    let ds = 0, dv = 0;
    if (e.key === "ArrowLeft") ds = -step;
    else if (e.key === "ArrowRight") ds = step;
    else if (e.key === "ArrowUp") dv = step;
    else if (e.key === "ArrowDown") dv = -step;
    else return;
    e.preventDefault();
    setFromHsva({ s: hsva.s + ds, v: hsva.v + dv }, true);
  }, { signal: ctx.signal });

  pointerDrag(
    hueBar,
    {
      onStart: (info) => {
        if (disabled || info.rect.width <= 0) return false;
        ctx.beginTransaction();
        setFromHsva({ h: (info.x / info.rect.width) * 360 }, false);
      },
      onMove: (info) => {
        if (info.rect.width <= 0) return;
        setFromHsva({ h: (info.x / info.rect.width) * 360 }, false);
      },
      onEnd: () => {
        ctx.commitTransaction();
      },
    },
    ctx.signal,
  );
  hueBar.addEventListener("keydown", (e) => {
    if (disabled) return;
    const step = e.shiftKey ? 1 : 5;
    let next: number;
    if (e.key === "ArrowLeft" || e.key === "ArrowDown") next = hsva.h - step;
    else if (e.key === "ArrowRight" || e.key === "ArrowUp") next = hsva.h + step;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = 360;
    else return;
    e.preventDefault();
    setFromHsva({ h: next }, true);
  }, { signal: ctx.signal });

  if (alphaBar) {
    pointerDrag(
      alphaBar,
      {
        onStart: (info) => {
          if (disabled || info.rect.width <= 0) return false;
          ctx.beginTransaction();
          setFromHsva({ a: info.x / info.rect.width }, false);
        },
        onMove: (info) => {
          if (info.rect.width <= 0) return;
          setFromHsva({ a: info.x / info.rect.width }, false);
        },
        onEnd: () => {
          ctx.commitTransaction();
        },
      },
      ctx.signal,
    );
    alphaBar.addEventListener("keydown", (e) => {
      if (disabled) return;
      const step = e.shiftKey ? 0.01 : 0.05;
      let next: number;
      if (e.key === "ArrowLeft" || e.key === "ArrowDown") next = rgba.a - step;
      else if (e.key === "ArrowRight" || e.key === "ArrowUp") next = rgba.a + step;
      else if (e.key === "Home") next = 0;
      else if (e.key === "End") next = 1;
      else return;
      e.preventDefault();
      setFromHsva({ a: next }, true);
    }, { signal: ctx.signal });
  }

  for (const btn of modeButtons) {
    btn.addEventListener("click", () => {
      if (disabled) return;
      const next = btn.dataset.mode as ColorMode;
      if (next === mode) return;
      mode = next;
      for (const b of modeButtons) b.setAttribute("aria-checked", b === btn ? "true" : "false");
      rebuildChannels();
      render();
    }, { signal: ctx.signal });
  }

  for (const { hex, chip } of swatchButtons) {
    chip.addEventListener("click", () => {
      if (disabled) return;
      const next = parseColor(hex);
      if (withAlpha && !hasAlphaFormat(detectColorFormat(hex))) next.a = rgba.a;
      setRgba(next, true);
      emit(true);
    }, { signal: ctx.signal });
  }

  const setDisabled = (next: boolean) => {
    disabled = next;
    swatchBtn.disabled = next;
    hexInput.disabled = next;
    if (eyedropperBtn) eyedropperBtn.disabled = next;
    for (const b of modeButtons) b.disabled = next;
    for (const s of swatchButtons) s.chip.disabled = next;
    for (const c of channelInputs) c.el.disabled = next;
    for (const slider of [svArea, hueBar, alphaBar]) {
      if (!slider) continue;
      slider.setAttribute("aria-disabled", String(next));
      slider.tabIndex = next ? -1 : 0;
    }
    if (next) setOpen(false);
  };

  rebuildChannels();
  render();
  if (disabled) setDisabled(true);

  return {
    el: row,
    sync(value: unknown) {
      const next = parseColor(value, targetFormat);
      if (!withAlpha) next.a = 1;
      if (!rgbaClose(next, rgba)) setRgba(next, true);
      render();
    },
    setDisabled,
  };
}
