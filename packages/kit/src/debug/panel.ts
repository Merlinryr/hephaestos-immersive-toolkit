import { createColorControl } from "./controls/color-picker.ts";
import { createCurveControl } from "./controls/curve-editor.ts";
import { createMonitorControl } from "./controls/monitor.ts";
import {
  createButtonRow,
  createCheckboxControl,
  createNumberControl,
  createRangeControl,
  createSeparator,
  createTextControl,
  createToggleControl,
} from "./controls/primitives.ts";
import { createSegmentedControl, createSelectControl } from "./controls/select.ts";
import { createVec2Control, createVec3Control, createVec4Control } from "./controls/vector.ts";
import { bindRovingTabindex, el, pointerDrag, svgEl, uid } from "./dom.ts";
import { clamp, cloneValue, HistoryStack, inferSchema, valuesEqual } from "./infer.ts";
import { ensureStyles } from "./styles.ts";
import type {
  ControlBinding,
  ControlContext,
  ControlSchema,
  ControlView,
  FolderHandle,
  MonitorBinding,
  Panel,
  PanelContainer,
  PanelLayout,
  PanelOptions,
  PanelView,
  SheetDetent,
  TabOptions,
  ThemeMode,
} from "./types.ts";

type Scope = { body: HTMLElement; path: string; parent?: Scope; badge?: HTMLElement; modified: Set<string> };
type Entry = { path: string; prev: unknown; next: unknown; apply: (v: unknown) => void };
type Drag =
  | { kind: "idle" }
  | { kind: "panel"; startX: number; startY: number; origX: number; origY: number }
  | { kind: "resize"; startX: number; startW: number }
  | { kind: "sheet"; startY: number; startH: number; moved: boolean };

const DETENTS: readonly [SheetDetent, number][] = [["closed", 0], ["peek", 0.34], ["half", 0.56], ["full", 0.88]];
const TAP_NEXT: Record<SheetDetent, SheetDetent> = { closed: "half", peek: "half", half: "full", full: "peek" };
const MARGIN = 8;
const ICON = {
  tune: "M4 7h10m4 0h2M4 12h2m4 0h10M4 17h12m4 0h0M16 5v4M8 10v4M18 15v4",
  undo: "M4 9h10a5 5 0 0 1 0 10H9M4 9l4-4M4 9l4 4",
  redo: "M20 9H10a5 5 0 0 0 0 10h5M20 9l-4-4M20 9l-4 4",
  theme: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 0v18",
  close: "M6 9l6 6 6-6",
  chevron: "M9 6l6 6-6 6",
  clear: "M6 6l12 12M18 6 6 18",
};

const icon = (d: string, cls?: string) =>
  svgEl("svg", { class: cls, viewBox: "0 0 24 24", width: 16, height: 16, fill: "none", stroke: "currentColor", "stroke-width": 1.6, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" }, svgEl("path", { d }));
const iconBtn = (label: string, d: string) => el("button", { type: "button", class: "hph-icon-btn", "aria-label": label, title: label }, icon(d));
const join = (a: string, b: string) => (a ? `${a}.${b}` : b);
const isPlain = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && [Object.prototype, null].includes(Object.getPrototypeOf(v));
const typing = (t: EventTarget | null) =>
  t instanceof HTMLTextAreaElement ||
  (t instanceof HTMLElement && t.isContentEditable) ||
  (t instanceof HTMLInputElement && !["checkbox", "radio", "range", "button", "color", "file"].includes(t.type));

function createView(ctx: ControlContext<any>, s: ControlSchema): ControlView {
  switch (s.type) {
    case "number": return createNumberControl(ctx, s);
    case "range": return createRangeControl(ctx, s);
    case "toggle": return createToggleControl(ctx, s);
    case "checkbox": return createCheckboxControl(ctx, s);
    case "text": return createTextControl(ctx, s);
    case "select":
    case "segmented": return (s.type === "segmented" || s.variant === "segmented" ? createSegmentedControl : createSelectControl)(ctx, s);
    case "vec2": return createVec2Control(ctx, s);
    case "vec3": return createVec3Control(ctx, s);
    case "vec4": return createVec4Control(ctx, s);
    case "color": return createColorControl(ctx, s);
    case "curve": return createCurveControl(ctx, s);
    case "folder": return createTextControl(ctx, { type: "text", readonly: true, label: s.label });
  }
}

export function createPanel(options: PanelOptions = {}): Panel {
  ensureStyles();
  const ctrl = new AbortController();
  const { signal } = ctrl;

  const title = options.title ?? "Hephaestos";
  const defaultWidth = clamp(options.width ?? 312, 268, 480);
  const mq = globalThis.matchMedia?.("(max-width: 640px)");
  let layout: PanelLayout = mq?.matches ? "mobile" : "desktop";
  let view: PanelView = options.collapsed ? "collapsed" : "expanded";
  let detent: SheetDetent = options.detent ?? (options.collapsed ? "closed" : "half");
  let theme: ThemeMode = options.theme ?? "dark";
  let drag: Drag = { kind: "idle" };
  let pos: { x: number; y: number } | undefined;
  let width = defaultWidth;
  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  let batch: Entry[] | undefined;
  let saved: Map<FolderHandle, boolean> | undefined;

  const history = new HistoryStack<Entry>();
  const bindings: ControlBinding[] = [];
  const monitors: MonitorBinding[] = [];
  const views: ControlView[] = [];
  const folders: { el: HTMLElement; body: HTMLElement; handle: FolderHandle }[] = [];

  const pillText = el("span");
  const pill = el("button", { type: "button", class: "hph-pill", "aria-label": "Open debug panel" }, icon(ICON.tune), el("span", {}, title), pillText);
  const sheetHandle = el("button", { type: "button", class: "hph-sheet-handle", "aria-label": "Resize debug sheet" });
  const resizeHandle = el("div", { class: "hph-resize-handle", "aria-hidden": "true" });
  const undoBtn = iconBtn("Undo", ICON.undo);
  const redoBtn = iconBtn("Redo", ICON.redo);
  const themeBtn = iconBtn("Toggle theme", ICON.theme);
  const closeBtn = iconBtn("Collapse debug panel", ICON.close);
  const header = el("div", { class: "hph-header" }, el("span", { class: "hph-title" }, title), el("div", { class: "hph-header-actions" }, undoBtn, redoBtn, themeBtn, closeBtn));
  const slot = el("div", { hidden: true });
  const search = el("input", { type: "search", class: "hph-search", placeholder: "Filter controls...", "aria-label": "Filter controls" });
  const clearBtn = el("button", { type: "button", class: "hph-search-clear", "aria-label": "Clear filter", hidden: true }, icon(ICON.clear));
  const searchWrap = options.searchable !== false && el("div", { class: "hph-search-wrap" }, search, clearBtn);
  const body = el("div", { class: "hph-body" });
  const empty = el("div", { class: "hph-empty", role: "status", hidden: true }, "No matching controls");
  const footer = el("div", { class: "hph-footer", hidden: true });
  const toastEl = el("div", { class: "hph-toast", "aria-hidden": "true", hidden: true });
  const live = el("div", { class: "hph-sr-only", "aria-live": "polite" });
  const panelEl = el("div", { class: "hph-panel" }, sheetHandle, resizeHandle, header, slot, searchWrap, body, empty, footer, toastEl);
  const root = el("aside", { class: "hph-root", "data-hephaestos-debug": true, role: "region", "aria-label": `${title} debug panel` }, pill, panelEl, live);

  const render = () => {
    Object.assign(root.dataset, { theme, layout, view, detent });
    sheetHandle.setAttribute("aria-label", `Resize debug sheet (${detent})`);
    const placed = layout === "desktop" && pos;
    root.style.left = placed ? `${pos!.x}px` : "";
    root.style.top = placed ? `${pos!.y}px` : "";
    root.style.right = placed ? "auto" : "";
    root.style.setProperty("--hph-width", `${width}px`);
    undoBtn.disabled = !history.canUndo;
    redoBtn.disabled = !history.canRedo;
  };
  const place = (x: number, y: number) => {
    const r = root.getBoundingClientRect();
    pos = { x: clamp(x, MARGIN, Math.max(MARGIN, innerWidth - r.width - MARGIN)), y: clamp(y, MARGIN, Math.max(MARGIN, innerHeight - r.height - MARGIN)) };
    render();
  };

  const setView = (v: PanelView) => {
    view = v;
    render();
    if (v === "expanded" && pos) place(pos.x, pos.y);
  };
  const setDetent = (d: SheetDetent) => {
    const refocus = d === "closed" && panelEl.matches(":focus-within");
    detent = d;
    render();
    if (refocus) pill.focus();
  };
  const setTheme = (t: ThemeMode) => void ((theme = t), render());
  const announce = (msg: string) => {
    if (live.textContent === msg) {
      live.textContent = "";
      requestAnimationFrame(() => (live.textContent = msg));
    } else live.textContent = msg;
  };
  const toast = (msg: string) => {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toastEl.hidden = true), 1800);
  };

  const record = (path: string, prev: unknown, next: unknown, apply: (v: unknown) => void) => {
    if (valuesEqual(prev, next)) return;
    const entry = { path, prev, next, apply };
    if (batch) batch.push(entry);
    else history.push(entry);
    render();
  };
  const step = (e: Entry | undefined, dir: "prev" | "next", verb: string) => {
    if (!e) return;
    e.apply(e[dir]);
    render();
    announce(`${verb} ${e.path}`);
  };
  const undo = () => step(history.undo(), "prev", "Undo");
  const redo = () => step(history.redo(), "next", "Redo");
  const refresh = () => {
    for (const b of bindings) b.refresh();
    for (const m of monitors) m.sample();
  };
  const resetAll = () => {
    const list: Entry[] = (batch = []);
    for (const b of bindings) b.reset();
    batch = undefined;
    if (list.length) record("all", list.map((e) => e.prev), list.map((e) => e.next), (vals) => list.forEach((e, i) => e.apply((vals as unknown[])[i])));
  };

  const markModified = (scope: Scope, id: string, mod: boolean) => {
    for (let s: Scope | undefined = scope; s; s = s.parent) {
      if (mod) s.modified.add(id);
      else s.modified.delete(id);
      if (s.badge) {
        s.badge.textContent = String(s.modified.size);
        s.badge.hidden = !s.modified.size;
      }
    }
  };

  const bindControl = (scope: Scope, target: Record<string, unknown>, key: string, schema?: ControlSchema): ControlBinding => {
    const value = target[key];
    const s = inferSchema(key, value, schema);
    if (s.type === "folder" && isPlain(value)) {
      const f = makeFolder(scope, s.label ?? key, s.expanded);
      const children = Object.keys(value).map((k) => {
        const sub = s.controls?.[k];
        return f.bind(value, k, isPlain(sub) && "type" in sub ? (sub as ControlSchema) : undefined);
      });
      return {
        key,
        path: join(scope.path, key),
        el: f.el,
        refresh: () => children.forEach((c) => c.refresh()),
        reset: () => children.forEach((c) => c.reset()),
        setDisabled: (d) => children.forEach((c) => c.setDisabled(d)),
      };
    }

    const id = uid();
    const path = join(scope.path, key);
    const initial = cloneValue(value);
    // pending: uncommitted set({ commit: false }) edits awaiting a committing set
    let tx: { kind: "idle" } | { kind: "open" | "pending"; prev: unknown } = { kind: "idle" };
    let ui!: ControlView;
    const get = () => target[key];
    const update = () => {
      const mod = !valuesEqual(get(), initial);
      ui.el.dataset.modified = String(mod);
      markModified(scope, id, mod);
    };
    const write = (next: unknown) => {
      target[key] = next;
      update();
      s.onChange?.(next);
    };
    const apply = (v: unknown) => {
      write(cloneValue(v));
      ui.sync(get());
    };
    const ctx: ControlContext<any> = {
      id,
      label: s.label ?? key,
      key,
      path,
      initialValue: initial,
      get,
      set(next, opts) {
        const prev = tx.kind === "idle" ? cloneValue(get()) : tx.prev;
        write(next);
        if (opts?.source === "external") ui.sync(next);
        if (tx.kind === "open") return;
        if (opts?.commit === false) tx = { kind: "pending", prev };
        else {
          tx = { kind: "idle" };
          record(path, prev, cloneValue(next), apply);
        }
      },
      beginTransaction() {
        tx = { kind: "open", prev: tx.kind === "idle" ? cloneValue(get()) : tx.prev };
      },
      commitTransaction() {
        if (tx.kind !== "open") return;
        record(path, tx.prev, cloneValue(get()), apply);
        tx = { kind: "idle" };
      },
      reset() {
        const prev = cloneValue(get());
        tx = { kind: "idle" };
        apply(initial);
        record(path, prev, cloneValue(initial), apply);
      },
      announce,
      signal,
    };
    ui = createView(ctx, s);
    if (s.hint) ui.el.title = s.hint;
    if (s.disabled) ui.setDisabled?.(true);
    scope.body.append(ui.el);
    views.push(ui);
    update();
    const binding: ControlBinding = {
      key,
      path,
      el: ui.el,
      refresh() {
        ui.sync(get());
        update();
      },
      reset: ctx.reset,
      setDisabled: (d) => ui.setDisabled?.(d),
    };
    bindings.push(binding);
    return binding;
  };

  const container = (scope: Scope): PanelContainer => {
    const put = <T extends HTMLElement>(n: T) => (scope.body.append(n), n);
    return {
    folder: (t, o) => makeFolder(scope, t, o?.expanded),
    tabs: (items) => makeTabs(scope, items),
    add: (key, value, schema) => bindControl(scope, { [key]: value }, key, schema),
    bind: (target: Record<string, unknown>, key: string, schema?: ControlSchema) => bindControl(scope, target, key, schema),
    monitor(label, getter, opts) {
      const m = createMonitorControl(label, getter, opts, signal);
      put(m.el);
      monitors.push(m);
      m.sample();
      return m;
    },
    button: (label, onClick, opts) => put(createButtonRow([{ ...opts, label, onClick }], signal)),
    buttons: (items) => put(createButtonRow(items, signal)),
    separator: (label) => put(createSeparator(label)),
    };
  };

  function makeFolder(scope: Scope, folderTitle: string, expanded = true): FolderHandle {
    const id = uid("hph-folder");
    const badge = el("span", { class: "hph-folder-badge", hidden: true });
    const head = el(
      "button",
      { type: "button", class: "hph-folder-head", "aria-expanded": String(expanded), "aria-controls": id },
      icon(ICON.chevron, "hph-folder-chevron"),
      el("span", { class: "hph-folder-title" }, folderTitle),
      badge,
    );
    const fbody = el("div", { class: "hph-folder-body", id, role: "group", "aria-label": folderTitle, hidden: !expanded });
    const fel = el("div", { class: "hph-folder" }, head, fbody);
    scope.body.append(fel);
    const setExpanded = (v: boolean) => {
      head.setAttribute("aria-expanded", String(v));
      fbody.hidden = !v;
    };
    head.addEventListener("click", () => setExpanded(fbody.hidden), { signal });
    const child: Scope = { body: fbody, path: join(scope.path, folderTitle), parent: scope, badge, modified: new Set() };
    const handle: FolderHandle = { ...container(child), el: fel, title: folderTitle, setExpanded, isExpanded: () => !fbody.hidden };
    folders.push({ el: fel, body: fbody, handle });
    return handle;
  }

  function makeTabs(scope: Scope, items: readonly (string | TabOptions)[]): FolderHandle[] {
    const list = el("div", { class: "hph-tabs", role: "tablist" });
    scope.body.append(list);
    const tabs = items.map((item, i) => {
      const { label, id = uid("hph-tab") } = typeof item === "string" ? { label: item } : item;
      const tab = el("button", { type: "button", class: "hph-tab", role: "tab", id: `${id}-tab`, "aria-selected": String(i === 0), "aria-controls": id }, label);
      const pane = el("div", { role: "tabpanel", id, "aria-labelledby": `${id}-tab`, hidden: i !== 0 });
      list.append(tab);
      scope.body.append(pane);
      tab.addEventListener("click", () => select(i), { signal });
      const handle: FolderHandle = {
        ...container({ body: pane, path: join(scope.path, label), parent: scope, modified: new Set() }),
        el: pane,
        title: label,
        setExpanded: (v) => v && select(i),
        isExpanded: () => !pane.hidden,
      };
      return { tab, pane, handle };
    });
    const select = (i: number) =>
      tabs.forEach((t, j) => {
        t.tab.setAttribute("aria-selected", String(i === j));
        t.tab.tabIndex = i === j ? 0 : -1;
        t.pane.hidden = i !== j;
      });
    bindRovingTabindex(list, ".hph-tab", "horizontal", signal);
    return tabs.map((t) => t.handle);
  }

  const filter = () => {
    const q = search.value.trim().toLowerCase();
    clearBtn.hidden = !q;
    if (q && !saved) saved = new Map(folders.map((f) => [f.handle, f.handle.isExpanded()]));
    let visible = 0;
    body.querySelectorAll<HTMLElement>(".hph-row").forEach((row) => {
      const text = `${row.querySelector(".hph-label")?.textContent ?? ""} ${row.dataset.path ?? ""}`.toLowerCase();
      row.hidden = !!q && !text.includes(q);
      if (!row.hidden && !row.closest("[role=tabpanel][hidden]")) visible++;
    });
    for (const m of monitors) m.el.hidden = !!q;
    body.querySelectorAll<HTMLElement>(".hph-btn-row,.hph-separator").forEach((n) => (n.hidden = !!q));
    for (const f of folders) {
      const hit = !!f.body.querySelector(".hph-row:not([hidden])");
      f.el.hidden = !!q && !hit;
      if (q && hit) f.handle.setExpanded(true);
    }
    if (!q && saved) {
      for (const [h, v] of saved) h.setExpanded(v);
      saved = undefined;
    }
    empty.hidden = !q || visible > 0;
  };

  const rootScope: Scope = { body, path: "", modified: new Set() };
  const panel: Panel = {
    ...container(rootScope),
    el: root,
    signal,
    get layout() { return layout; },
    get view() { return view; },
    get detent() { return detent; },
    setView,
    setDetent,
    setTheme,
    setPillText: (t) => void (pillText.textContent = t),
    setFooter(node) {
      footer.replaceChildren(node);
      footer.hidden = false;
    },
    setHeaderWidget(node) {
      slot.replaceChildren(node);
      slot.hidden = false;
    },
    refresh,
    resetAll,
    undo,
    redo,
    announce,
    toast,
    registerBinding: (b) => void bindings.push(b),
    destroy: () => ctrl.abort(),
  };

  const on = (t: EventTarget, type: string, fn: (e: any) => void) => t.addEventListener(type, fn, { signal });
  on(pill, "click", () => (layout === "desktop" ? setView("expanded") : setDetent("half")));
  on(closeBtn, "click", () => {
    if (layout === "desktop") setView("collapsed");
    else setDetent("closed");
    pill.focus();
  });
  on(undoBtn, "click", undo);
  on(redoBtn, "click", redo);
  on(themeBtn, "click", () => setTheme(theme === "dark" ? "light" : "dark"));
  on(search, "input", filter);
  on(search, "keydown", (e: KeyboardEvent) => {
    if (e.key !== "Escape" || !search.value) return;
    e.stopPropagation();
    search.value = "";
    filter();
  });
  on(clearBtn, "click", () => {
    search.value = "";
    filter();
    search.focus();
  });
  on(root, "keydown", (e: KeyboardEvent) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || typing(e.target)) return;
    const k = e.key.toLowerCase();
    const isRedo = (k === "z" && e.shiftKey) || (k === "y" && e.ctrlKey);
    if (k !== "z" && !isRedo) return;
    e.preventDefault();
    if (isRedo) redo();
    else undo();
  });
  on(sheetHandle, "click", (e: MouseEvent) => e.detail === 0 && setDetent(TAP_NEXT[detent]));
  on(resizeHandle, "dblclick", () => {
    width = defaultWidth;
    render();
  });
  on(globalThis, "resize", () => pos && place(pos.x, pos.y));
  mq?.addEventListener("change", (e) => {
    layout = e.matches ? "mobile" : "desktop";
    render();
  }, { signal });

  pointerDrag(header, {
    onStart({ event: e }) {
      if (layout !== "desktop" || (e.target as Element).closest("button")) return false;
      const r = root.getBoundingClientRect();
      drag = { kind: "panel", startX: e.clientX, startY: e.clientY, origX: r.left, origY: r.top };
    },
    onMove({ event: e }) {
      if (drag.kind === "panel") place(drag.origX + e.clientX - drag.startX, drag.origY + e.clientY - drag.startY);
    },
    onEnd: () => void (drag = { kind: "idle" }),
  }, signal);

  pointerDrag(resizeHandle, {
    onStart({ event: e }) {
      if (layout !== "desktop") return false;
      drag = { kind: "resize", startX: e.clientX, startW: width };
    },
    onMove({ event: e }) {
      if (drag.kind !== "resize") return;
      const w = clamp(drag.startW - (e.clientX - drag.startX), 260, Math.min(480, Math.max(260, innerWidth - 24)));
      const nextX = pos ? pos.x - (w - width) : 0;
      width = w;
      if (pos) place(nextX, pos.y);
      else render();
    },
    onEnd: () => void (drag = { kind: "idle" }),
  }, signal);

  pointerDrag(sheetHandle, {
    onStart({ event: e }) {
      if (layout !== "mobile") return false;
      drag = { kind: "sheet", startY: e.clientY, startH: panelEl.getBoundingClientRect().height, moved: false };
    },
    onMove({ event: e }) {
      if (drag.kind !== "sheet") return;
      const dy = e.clientY - drag.startY;
      if (Math.abs(dy) > 4) drag.moved = true;
      if (!drag.moved) return;
      panelEl.style.transition = "none";
      panelEl.style.height = `${clamp(drag.startH - dy, 0, innerHeight * 0.92)}px`;
    },
    onEnd({ event: e }) {
      const d = drag;
      drag = { kind: "idle" };
      panelEl.style.transition = panelEl.style.height = "";
      if (d.kind !== "sheet") return;
      if (!d.moved) return setDetent(TAP_NEXT[detent]);
      const dy = e.clientY - d.startY;
      const frac = (d.startH - dy) / innerHeight;
      let i = DETENTS.reduce((best, [, f], j) => (Math.abs(f - frac) < Math.abs(DETENTS[best][1] - frac) ? j : best), 0);
      const cur = DETENTS.findIndex(([n]) => n === detent);
      if (i === cur && Math.abs(dy) > 48) i = clamp(cur + (dy < 0 ? 1 : -1), 0, DETENTS.length - 1);
      setDetent(DETENTS[i][0]);
    },
  }, signal);

  const timer = setInterval(() => {
    if (!document.hidden) for (const m of monitors) {
      try { m.sample(); } catch {}
    }
  }, options.refreshMs ?? 250);

  signal.addEventListener("abort", () => {
    clearInterval(timer);
    clearTimeout(toastTimer);
    for (const v of views) v.dispose?.();
    root.remove();
  }, { once: true });

  render();
  (options.container ?? document.body).append(root);
  if (options.signal?.aborted) ctrl.abort();
  else options.signal?.addEventListener("abort", () => ctrl.abort(), { once: true, signal });
  return panel;
}
