import type { MountHandle } from "../shell/index.ts";

const CSS = `position:fixed;top:8px;right:8px;z-index:99999;max-height:90vh;overflow:auto;padding:8px;
background:#000c;color:#ddd;font:11px/1.4 ui-monospace,monospace;border-radius:4px;min-width:200px`;

export function attach(handle: MountHandle, signal: AbortSignal) {
  const el = (tag: string, text = "", parent: HTMLElement = root) => {
    const e = document.createElement(tag);
    e.textContent = text;
    parent.append(e);
    return e;
  };
  const root = document.createElement("div");
  root.style.cssText = CSS;
  document.body.append(root);
  const stats = el("pre");
  stats.style.margin = "0";
  const passes = el("pre");
  passes.style.margin = "0";
  let timings: Record<string, number> = {};

  const graph = handle.graph;
  if (graph) {
    el("b", "settings");
    for (const [key, value] of Object.entries(graph.settings)) {
      const label = el("label", key + " ");
      label.style.display = "block";
      const input = el("input", "", label) as HTMLInputElement;
      input.type = typeof value === "boolean" ? "checkbox" : typeof value === "number" ? "number" : "text";
      if (typeof value === "boolean") input.checked = value;
      else input.value = String(value);
      input.step = "any";
      input.oninput = () => {
        graph.settings[key] = input.type === "checkbox" ? input.checked : input.type === "number" ? +input.value : input.value;
      };
    }
    el("b", "steps");
    for (const name of graph.stepNames) {
      const label = el("label", " " + name);
      label.style.display = "block";
      const box = document.createElement("input");
      box.type = "checkbox";
      box.checked = graph.isEnabled(name);
      box.onchange = () => graph.setEnabled(name, box.checked);
      label.prepend(box);
    }
    el("button", "export scene.json").onclick = () => {
      const text = JSON.stringify(graph.toJSON(), null, 2);
      navigator.clipboard?.writeText(text).catch(() => {});
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
      a.download = "scene.json";
      a.click();
      URL.revokeObjectURL(a.href);
    };
  }

  const update = () => {
    const ms = handle.frameMs;
    const q = handle.quality;
    const c = handle.canvas;
    stats.textContent = [
      `frame ${ms.toFixed(1)} ms  ${ms ? (1000 / ms).toFixed(0) : "-"} fps`,
      `tier ${handle.tier}  status ${handle.status}`,
      `quality ${q?.level ?? "off"}  scale ${q?.scale ?? 1}`,
      `res ${c ? `${c.width}x${c.height}` : "-"}`,
    ].join("\n");
    passes.textContent = Object.entries(Object.keys(timings).length ? timings : handle.passTimings).map(([k, v]) => `${k.padEnd(14)} ${v.toFixed(2)} ms`).join("\n");
  };
  const timer = setInterval(update, 250);
  update();
  signal.addEventListener("abort", () => {
    clearInterval(timer);
    root.remove();
  }, { once: true });

  return {
    setPassTimings(next: Record<string, number>) {
      timings = next;
    },
  };
}
