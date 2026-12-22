import type { ControlContext } from "./types.ts";

type Child = Node | string | null | undefined | false;

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs?: Record<string, string | number | boolean | null | undefined>,
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === null || v === undefined || v === false) continue;
    node.setAttribute(k, v === true ? "" : String(v));
  }
  for (const c of children) if (c) node.append(c);
  return node;
}

export function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs?: Record<string, string | number | undefined>,
  ...children: (Node | null | undefined | false)[]
): SVGElementTagNameMap[K] {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs ?? {})) if (v !== undefined) node.setAttribute(k, String(v));
  for (const c of children) if (c) node.append(c);
  return node;
}

let counter = 0;
export const uid = (prefix = "hph") => `${prefix}-${++counter}`;

export type DragEventInfo = {
  x: number;
  y: number;
  dx: number;
  dy: number;
  startX: number;
  startY: number;
  rect: DOMRect;
  shiftKey: boolean;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  event: PointerEvent;
};

export function pointerDrag(
  target: Element,
  handlers: {
    onStart?(info: DragEventInfo): void | false;
    onMove?(info: DragEventInfo): void;
    onEnd?(info: DragEventInfo): void;
  },
  signal: AbortSignal,
): void {
  let drag: AbortController | null = null;

  target.addEventListener(
    "pointerdown",
    (ev) => {
      const down = ev as PointerEvent;
      if (drag || !down.isPrimary || (down.pointerType === "mouse" && down.button !== 0)) return;
      const rect = target.getBoundingClientRect();
      const startX = down.clientX - rect.left, startY = down.clientY - rect.top;
      const info = (e: PointerEvent): DragEventInfo => ({
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
        dx: e.clientX - down.clientX,
        dy: e.clientY - down.clientY,
        startX,
        startY,
        rect,
        shiftKey: e.shiftKey,
        altKey: e.altKey,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
        event: e,
      });
      if (handlers.onStart?.(info(down)) === false) return;

      const active = new AbortController();
      drag = active;
      let last = down;
      const end = (e: PointerEvent) => {
        if (drag !== active) return;
        drag = null;
        active.abort();
        if (target.hasPointerCapture(down.pointerId)) target.releasePointerCapture(down.pointerId);
        handlers.onEnd?.(info(e));
      };
      const opts = { signal: active.signal };
      const isMine = (e: Event) => (e as PointerEvent).pointerId === down.pointerId;
      target.addEventListener("pointermove", (e) => {
        if (!isMine(e)) return;
        last = e as PointerEvent;
        handlers.onMove?.(info(last));
      }, opts);
      for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
        target.addEventListener(type, (e) => isMine(e) && end(e as PointerEvent), opts);
      }
      signal.addEventListener("abort", () => end(last), opts);
      try {
        target.setPointerCapture(down.pointerId);
      } catch {}
    },
    { signal },
  );
}

/** Horizontal drag-to-scrub. On an unfocused input, a click without a drag still edits it. */
export function scrub(
  target: HTMLElement,
  h: { disabled(): boolean; start(): void; move(dx: number, mult: number): void; end(): void },
  signal: AbortSignal,
): void {
  let last = 0;
  let moved = false;
  pointerDrag(target, {
    onStart({ event }) {
      moved = false;
      if (h.disabled() || event.pointerType === "touch" || target.matches(":focus")) return false;
      event.preventDefault();
      last = event.clientX;
    },
    onMove({ dx, event, shiftKey, altKey }) {
      if (!moved) {
        if (Math.abs(dx) < 3) return;
        moved = true;
        h.start();
      }
      h.move(event.clientX - last, shiftKey ? 0.1 : altKey ? 10 : 1);
      last = event.clientX;
    },
    onEnd() {
      if (moved) h.end();
      else if (target instanceof HTMLInputElement) {
        target.focus();
        target.select();
      }
    },
  }, signal);
  // A real scrub must not end by focusing the input through a label's `for`.
  target.addEventListener("click", (e) => moved && e.preventDefault(), { signal });
}

export function createRow(
  ctx: ControlContext,
  opts: { stacked?: boolean; type?: string; scrub?: boolean; drawer?: boolean } = {},
) {
  const labelEl = el(
    "label",
    { class: opts.scrub ? "hph-label hph-label-scrub" : "hph-label", id: `${ctx.id}-label`, for: ctx.id },
    ctx.label,
  );
  const labelWrap = el("div", { class: "hph-label-wrap" }, el("span", { class: "hph-mod-dot", "aria-hidden": "true" }), labelEl);
  const controlEl = el("div", { class: "hph-control" });
  const drawerEl = opts.drawer ? el("div", { class: "hph-drawer", hidden: true }) : undefined;
  const row = el(
    "div",
    {
      class: opts.stacked ? "hph-row hph-row-stacked" : "hph-row",
      "data-control-type": opts.type,
      "data-path": ctx.path,
      "data-modified": "false",
    },
    el("div", { class: "hph-row-main" }, labelWrap, controlEl),
    drawerEl,
  );
  labelWrap.addEventListener("dblclick", () => ctx.reset(), { signal: ctx.signal });
  return { row, labelEl, labelWrap, controlEl, drawerEl };
}

export function bindRovingTabindex(
  container: HTMLElement,
  selector: string,
  orientation: "horizontal" | "vertical",
  signal: AbortSignal,
): void {
  const items = () =>
    Array.from(container.querySelectorAll<HTMLElement>(selector)).filter(
      (n) => !n.hasAttribute("disabled") && n.getAttribute("aria-disabled") !== "true",
    );
  const setActive = (active: HTMLElement | undefined) => {
    for (const n of items()) n.tabIndex = n === active ? 0 : -1;
  };
  const list = items();
  setActive(list.find((n) => n.getAttribute("aria-checked") === "true" || n.getAttribute("aria-selected") === "true") ?? list[0]);

  const [prev, next] = orientation === "horizontal" ? ["ArrowLeft", "ArrowRight"] : ["ArrowUp", "ArrowDown"];
  container.addEventListener(
    "keydown",
    (e) => {
      const all = items();
      const i = all.indexOf(e.target as HTMLElement);
      if (i < 0) return;
      const j =
        e.key === prev ? (i - 1 + all.length) % all.length
        : e.key === next ? (i + 1) % all.length
        : e.key === "Home" ? 0
        : e.key === "End" ? all.length - 1
        : -1;
      if (j < 0) return;
      e.preventDefault();
      setActive(all[j]);
      all[j].focus();
    },
    { signal },
  );
  container.addEventListener(
    "focusin",
    (e) => {
      if (items().includes(e.target as HTMLElement)) setActive(e.target as HTMLElement);
    },
    { signal },
  );
}
