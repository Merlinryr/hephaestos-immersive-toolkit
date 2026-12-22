import test from "node:test";
import assert from "node:assert/strict";

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
class Canvas extends EventTarget {
  style = { cssText: "" };
  width = 0;
  height = 0;
  getContext(kind: string) {
    if (kind === "webgl2") return gl2 ? {} : null;
    return { configure() {}, unconfigure() {} };
  }
}
let gl2 = true;
let frame: ((t: number) => void) | undefined;
const g = globalThis as any;
Object.assign(g, {
  HTMLCanvasElement: Canvas,
  location: { search: "" },
  window: new EventTarget(),
  document: Object.assign(new EventTarget(), { hidden: false, createElement: () => new Canvas() }),
  matchMedia: () => ({ matches: false }),
  ResizeObserver: class { observe() {} disconnect() {} },
  requestAnimationFrame: (f: (t: number) => void) => ((frame = f), 1),
  cancelAnimationFrame: () => {},
  devicePixelRatio: 1,
});

const devices: any[] = [];
const fakeGpu = {
  getPreferredCanvasFormat: () => "bgra8unorm",
  requestAdapter: async () => ({
    features: new Set(),
    requestDevice: async () => {
      let lose!: (i: unknown) => void;
      const d = Object.assign(new EventTarget(), {
        lost: new Promise((r) => (lose = r)),
        lose: () => lose({ reason: "unknown", message: "boom" }),
        destroy: () => lose({ reason: "destroyed" }),
        queue: { onSubmittedWorkDone: async () => {} },
        createShaderModule: () => ({ getCompilationInfo: async () => ({ messages: [{ type: "error", lineNum: 3, linePos: 7, message: "bad token" }] }) }),
      });
      devices.push(d);
      return d;
    },
  }),
};
const setGpu = (gpu: unknown) => Object.defineProperty(globalThis, "navigator", { value: { gpu, maxTouchPoints: 0 }, configurable: true });

const { mount } = await import("../src/shell/index.ts");

const element = () => Object.assign(new EventTarget(), {
  dataset: {} as Record<string, string>,
  textContent: "",
  clientWidth: 100,
  clientHeight: 100,
  replaceChildren() {},
});
const statuses = (el: EventTarget) => {
  const seen: string[] = [];
  el.addEventListener("hephaestos:status", (e) => seen.push(`${(e as CustomEvent).detail.status}:${(e as CustomEvent).detail.tier}`));
  return seen;
};
const scene = () => ({ draw() {} });

test("tier C without WebGPU and without webgl2 hook", async () => {
  setGpu(undefined);
  const el = element();
  const seen = statuses(el);
  const h = mount(el as any, scene, { fallback: "no gpu" });
  await tick();
  assert.equal(h.tier, "C");
  assert.equal(el.dataset.status, "fallback");
  assert.equal(el.dataset.tier, "C");
  assert.equal(el.textContent, "no gpu");
  assert.deepEqual(seen, ["loading:A", "fallback:C"]);
  h.destroy();
});

test("tier B runs the webgl2 hook with a lifecycle", async () => {
  setGpu(undefined);
  let cleaned = 0;
  const h = mount(element() as any, scene, { webgl2: ({ gl, own }) => (assert.ok(gl), own(() => cleaned++)) });
  await tick();
  assert.equal(h.tier, "B");
  assert.equal(h.status, "fallback");
  h.destroy();
  assert.equal(cleaned, 1);
  gl2 = false;
  const c = mount(element() as any, scene, { webgl2: () => {} });
  await tick();
  assert.equal(c.tier, "C");
  gl2 = true;
  c.destroy();
});

test("tier A, shader errors, device loss recovery then fallback", async () => {
  setGpu(fakeGpu);
  const errors: any[] = [];
  let inits = 0;
  let cleaned = 0;
  const el = element();
  const seen = statuses(el);
  const h = mount(el as any, (ctx) => {
    inits++;
    ctx.own(() => cleaned++);
    ctx.shader("x", "main.wgsl");
    return scene();
  }, { maxRetries: 1, onError: (e) => errors.push(e) });
  await tick(5);
  assert.equal(h.tier, "A");
  assert.equal(h.status, "running");
  assert.deepEqual(errors[0], { kind: "shader", message: "main.wgsl:3:7 bad token", context: "main.wgsl:3:7 bad token" });

  devices.at(-1).lose();
  await tick(300);
  assert.equal(cleaned, 1);
  assert.equal(inits, 2);
  assert.equal(h.status, "running");

  devices.at(-1).lose();
  await tick(5);
  assert.equal(h.tier, "C");
  assert.deepEqual(errors.map((e) => e.kind), ["shader", "device-lost", "shader", "device-lost"]);
  assert.deepEqual(seen, ["loading:A", "running:A", "lost:A", "running:A", "fallback:C"]);
  h.destroy();
});

test("sustained slow frames emit degraded", async () => {
  setGpu(fakeGpu);
  const el = element();
  const seen = statuses(el);
  const h = mount(el as any, scene, {});
  await tick(5);
  const t0 = performance.now();
  for (let t = 40; t <= 2000; t += 40) { frame!(t0 + t); await tick(); }
  assert.equal(h.status, "degraded");
  assert.ok(h.quality!.scale < 1);
  assert.ok(seen.includes("degraded:A"));
  h.destroy();
});

test("fixed size ignores the element and the pixel budget", async () => {
  setGpu(fakeGpu);
  const h = mount(element() as any, scene, { size: [3840, 2160], adaptive: false });
  await tick(5);
  assert.equal(h.canvas!.width, 3840);
  assert.equal(h.canvas!.height, 2160);
  assert.equal(h.quality, undefined);
  h.destroy();
});
