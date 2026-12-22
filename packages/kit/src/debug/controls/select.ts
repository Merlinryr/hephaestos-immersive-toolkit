import { bindRovingTabindex, createRow, el, svgEl } from "../dom.ts";
import { normalizeOptions, valuesEqual } from "../infer.ts";
import type { ControlContext, ControlView, SelectSchema } from "../types.ts";

export function createSegmentedControl(ctx: ControlContext<unknown>, schema: SelectSchema): ControlView {
  const options = normalizeOptions(schema.options);
  const { row, controlEl } = createRow(ctx, { type: "segmented" });
  const btns = options.map((o) => {
    const b = el("button", { type: "button", role: "radio", class: "hph-seg-btn", disabled: o.disabled, title: o.label }, o.label);
    b.addEventListener("click", () => {
      ctx.set(o.value, { commit: true });
      sync(ctx.get());
    }, { signal: ctx.signal });
    return b;
  });
  const group = el("div", { role: "radiogroup", id: ctx.id, "aria-labelledby": `${ctx.id}-label`, class: "hph-segmented" }, ...btns);
  controlEl.append(group);

  const sync = (value: unknown) => {
    const i = options.findIndex((o) => valuesEqual(o.value, value));
    const focused = group.matches(":focus-within");
    btns.forEach((b, j) => {
      b.setAttribute("aria-checked", String(i === j));
      if (!focused) b.tabIndex = i === j || (i < 0 && j === 0) ? 0 : -1;
    });
  };
  sync(ctx.get());
  bindRovingTabindex(group, ".hph-seg-btn", "horizontal", ctx.signal);
  group.addEventListener("keydown", (e) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    const focused = document.activeElement as HTMLButtonElement | null;
    const j = focused ? btns.indexOf(focused) : -1;
    if (j >= 0 && !options[j].disabled) {
      ctx.set(options[j].value, { commit: true });
      sync(ctx.get());
    }
  }, { signal: ctx.signal });
  const setDisabled = (d: boolean) => btns.forEach((b, j) => (b.disabled = d || !!options[j].disabled));
  if (schema.disabled) setDisabled(true);
  return { el: row, sync, setDisabled };
}

export function createSelectControl(ctx: ControlContext<unknown>, schema: SelectSchema): ControlView {
  if (schema.type === "segmented" || schema.variant === "segmented") return createSegmentedControl(ctx, schema);

  const options = normalizeOptions(schema.options);
  const listId = `${ctx.id}-list`;
  const optId = (i: number) => `${ctx.id}-opt-${i}`;
  const { row, controlEl } = createRow(ctx, { type: "select" });

  const valueEl = el("span", { class: "hph-select-value" });
  const caret = svgEl("svg", { class: "hph-select-caret", width: 14, height: 14, viewBox: "0 0 24 24", "aria-hidden": "true" },
    svgEl("path", { d: "M6 9l6 6 6-6", fill: "none", stroke: "currentColor", "stroke-width": 1.8, "stroke-linecap": "round", "stroke-linejoin": "round" }));
  const trigger = el("button", {
    type: "button",
    id: ctx.id,
    class: "hph-select-trigger",
    role: "combobox",
    "aria-haspopup": "listbox",
    "aria-expanded": "false",
    "aria-controls": listId,
    "aria-labelledby": `${ctx.id}-label`,
  }, valueEl, caret);
  const search = (schema.searchable ?? options.length >= 8)
    ? el("input", { type: "text", class: "hph-select-search", role: "combobox", "aria-expanded": "false", "aria-controls": listId, "aria-autocomplete": "list", placeholder: "Search…", "aria-label": `Search ${ctx.label}`, autocomplete: "off" })
    : null;
  const items = options.map((o, i) =>
    el("li", { id: optId(i), class: "hph-select-option", role: "option", "aria-selected": "false", "data-active": "false", "aria-disabled": o.disabled ? "true" : null, "data-index": i }, o.label),
  );
  const list = el("ul", { id: listId, class: "hph-select-list", role: "listbox", "aria-labelledby": `${ctx.id}-label` }, ...items);
  const empty = el("div", { class: "hph-empty", hidden: true }, "No matches");
  const menu = el("div", { class: "hph-select-menu", hidden: true }, search, list, empty);
  const root = el("div", { class: "hph-select" }, trigger, menu);
  controlEl.append(root);

  let state: "closed" | "open" = "closed";
  let active = -1;
  let typed = "", typedAt = 0;
  const focusEl = () => search ?? trigger;
  const usable = (i: number) => !items[i].hidden && !options[i].disabled;
  const selectedIndex = () => options.findIndex((o) => valuesEqual(o.value, ctx.get()));

  const setActive = (i: number) => {
    active = i;
    items.forEach((li, j) => li.setAttribute("data-active", String(j === i)));
    if (i >= 0) {
      focusEl().setAttribute("aria-activedescendant", optId(i));
      items[i].scrollIntoView?.({ block: "nearest" });
    } else focusEl().removeAttribute("aria-activedescendant");
  };
  // Next usable index from `from` in direction `dir`, clamped (no wrap).
  const seek = (from: number, dir: 1 | -1) => {
    for (let i = from; i >= 0 && i < items.length; i += dir) if (usable(i)) return i;
    return -1;
  };
  const filter = (q: string) => {
    const needle = q.trim().toLowerCase();
    items.forEach((li, i) => (li.hidden = !!needle && !options[i].label.toLowerCase().includes(needle)));
    empty.hidden = items.some((li) => !li.hidden);
    if (active < 0 || !usable(active)) setActive(seek(0, 1));
  };

  const open = () => {
    if (state === "open" || trigger.disabled) return;
    state = "open";
    menu.hidden = false;
    trigger.setAttribute("aria-expanded", "true");
    search?.setAttribute("aria-expanded", "true");
    if (search) search.value = "";
    filter("");
    const sel = selectedIndex();
    setActive(sel >= 0 && usable(sel) ? sel : seek(0, 1));
    const r = trigger.getBoundingClientRect();
    const bounds = root.closest(".hph-body")?.getBoundingClientRect();
    const topEdge = bounds ? Math.max(0, bounds.top) : 0;
    const bottomEdge = bounds ? Math.min(innerHeight, bounds.bottom) : innerHeight;
    const below = bottomEdge - r.bottom;
    const above = r.top - topEdge;
    const top = below < menu.offsetHeight + 8 && above > below;
    menu.dataset.placement = top ? "top" : "bottom";
    menu.style.top = top ? "auto" : "";
    menu.style.bottom = top ? "calc(100% + 4px)" : "";
    if (!globalThis.matchMedia?.("(pointer: coarse)").matches) search?.focus();
  };
  const close = (refocus: boolean) => {
    if (state === "closed") return;
    state = "closed";
    menu.hidden = true;
    trigger.setAttribute("aria-expanded", "false");
    search?.setAttribute("aria-expanded", "false");
    setActive(-1);
    if (refocus) trigger.focus();
  };
  const choose = (i: number) => {
    if (i < 0 || options[i].disabled) return;
    ctx.set(options[i].value, { commit: true });
    sync(ctx.get());
    close(true);
  };
  const typeahead = (ch: string) => {
    const now = performance.now();
    typed = now - typedAt > 600 ? ch : typed + ch;
    typedAt = now;
    const start = typed.length === 1 ? active + 1 : Math.max(active, 0);
    for (let k = 0; k < items.length; k++) {
      const i = (start + k) % items.length;
      if (usable(i) && options[i].label.toLowerCase().startsWith(typed)) return setActive(i);
    }
  };

  trigger.addEventListener("click", () => (state === "open" ? close(true) : open()), { signal: ctx.signal });
  // Space activates buttons on keyup in some browsers; keydown already handled it.
  trigger.addEventListener("keyup", (e) => e.key === " " && e.preventDefault(), { signal: ctx.signal });
  root.addEventListener("keydown", (e) => {
    const inSearch = e.target === search;
    const key = e.key;
    if (state === "closed") {
      if (e.target !== trigger) return;
      if (key === "Enter" || key === " " || key === "ArrowDown" || key === "ArrowUp") open();
      else if (key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        open();
        typeahead(key.toLowerCase());
      } else return;
      e.preventDefault();
      return;
    }
    if (key === "ArrowDown" || key === "ArrowUp") {
      const dir = key === "ArrowDown" ? 1 : -1;
      const next = seek(active + dir, dir);
      if (next >= 0) setActive(next);
    }
    else if (key === "Home" && !inSearch) setActive(seek(0, 1));
    else if (key === "End" && !inSearch) setActive(seek(items.length - 1, -1));
    else if (key === "Enter" || (key === " " && !inSearch)) choose(active);
    else if (key === "Escape") {
      e.stopPropagation();
      close(true);
    } else if (key === "Tab") return close(false);
    else if (!search && key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) typeahead(key.toLowerCase());
    else return;
    e.preventDefault();
  }, { signal: ctx.signal });
  search?.addEventListener("input", () => filter(search.value), { signal: ctx.signal });
  list.addEventListener("click", (e) => {
    const li = (e.target as Element).closest<HTMLElement>(".hph-select-option");
    if (li) choose(Number(li.dataset.index));
  }, { signal: ctx.signal });
  list.addEventListener("pointermove", (e) => {
    const li = (e.target as Element).closest<HTMLElement>(".hph-select-option");
    const i = li ? Number(li.dataset.index) : -1;
    if (i >= 0 && i !== active && usable(i)) setActive(i);
  }, { signal: ctx.signal });
  document.addEventListener("pointerdown", (e) => {
    if (state === "open" && !e.composedPath().includes(root)) close(root.matches(":focus-within"));
  }, { signal: ctx.signal });

  const sync = (value: unknown) => {
    const i = options.findIndex((o) => valuesEqual(o.value, value));
    valueEl.textContent = i >= 0 ? options[i].label : String(value ?? "");
    items.forEach((li, j) => li.setAttribute("aria-selected", String(i === j)));
  };
  const setDisabled = (d: boolean) => {
    if (d) close(false);
    trigger.disabled = d;
  };
  if (schema.disabled) setDisabled(true);
  sync(ctx.get());
  return { el: row, sync, setDisabled };
}
