import { createDevicePool } from "./device.ts";
import { clampDelta, pixelRatio } from "../utils/index.ts";

export type Status = "loading" | "running" | "lost" | "fallback";

export interface SceneContext {
  device: GPUDevice;
  context: GPUCanvasContext;
  canvas: HTMLCanvasElement;
  format: GPUTextureFormat;
  signal: AbortSignal;
  own: (fn: () => void) => void;
}

export interface Scene {
  draw(dt: number, time: number): void;
  resize?(width: number, height: number): void;
}

export interface MountOptions {
  coarsePixels?: number;
  finePixels?: number;
  maxDelta?: number;
  maxPending?: number;
  capture?: boolean;
  onStatus?: (status: Status, error?: unknown) => void;
}

const acquire = createDevicePool(async () => {
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
  return adapter && adapter.requestDevice();
});

const STEP = 1 / 60;
const messages = {
  fallback: "WebGPU not supported",
  lost: "The GPU connection was lost. Reload to restart.",
};

export function mount(
  element: HTMLElement,
  scene: (ctx: SceneContext) => Scene | Promise<Scene>,
  opts: MountOptions = {},
) {
  const { coarsePixels = 0.95e6, finePixels = 1.85e6, maxDelta = 0.1, maxPending = 2, onStatus } = opts;
  const owned = element instanceof HTMLCanvasElement;
  const abort = new AbortController();
  const { signal } = abort;
  const cleanup: (() => void)[] = [];
  const own = (fn: () => void) => void cleanup.push(fn);
  const listen = (target: EventTarget, type: string, fn: EventListener) => {
    target.addEventListener(type, fn, { signal });
  };
  let status: Status = "loading";
  let time = 0;
  let frames = 0;
  let capture: { frame(): Promise<void> } | undefined;

  const set = (next: Status, error?: unknown) => {
    status = next;
    onStatus?.(next, error);
  };
  const destroy = () => {
    if (signal.aborted) return;
    abort.abort();
    while (cleanup.length) cleanup.pop()!();
    if (!owned) element.replaceChildren();
  };
  const fail = (next: "lost" | "fallback", error?: unknown) => {
    if (signal.aborted) return;
    set(next, error);
    destroy();
    if (!owned) element.textContent = messages[next];
  };

  const handle = {
    destroy,
    get status() { return status; },
    get time() { return time; },
    get capture() { return capture; },
  };

  const boot = async () => {
    if (!navigator.gpu) return fail("fallback");
    const lease = await acquire((info) => fail("lost", info));
    if (!lease) return fail("fallback");
    if (signal.aborted) return lease.release();
    own(lease.release);
    const { device } = lease;
    listen(device, "uncapturederror", (e) => onStatus?.(status, (e as GPUUncapturedErrorEvent).error));

    const canvas = owned ? element : document.createElement("canvas");
    if (!owned) {
      canvas.style.cssText = "display:block;width:100%;height:100%";
      element.replaceChildren(canvas);
    }
    const context = canvas.getContext("webgpu")!;
    const format = navigator.gpu.getPreferredCanvasFormat();
    context.configure({ device, format, alphaMode: "opaque" });
    if (!owned) own(() => context.unconfigure());

    const s = await scene({ device, context, canvas, format, signal, own });
    if (signal.aborted) return;

    const coarse = matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 0;
    const budget = coarse ? coarsePixels : finePixels;
    const resize = () => {
      const { clientWidth: w, clientHeight: h } = element;
      const r = pixelRatio(w, h, devicePixelRatio, budget);
      canvas.width = Math.max(1, Math.round(w * r));
      canvas.height = Math.max(1, Math.round(h * r));
      s.resize?.(canvas.width, canvas.height);
    };
    const ro = new ResizeObserver(resize);
    ro.observe(element);
    own(() => ro.disconnect());
    resize();

    const step = (dt: number) => {
      s.draw(dt, time);
      time += dt;
    };
    const stepFixed = () => {
      step(STEP);
      time = ++frames * STEP;
    };

    set("running");
    if (opts.capture ?? location.search.includes("capture")) {
      capture = {
        async frame() {
          stepFixed();
          await device.queue.onSubmittedWorkDone();
        },
      };
      (globalThis as any).capture = capture;
      own(() => { if ((globalThis as any).capture === capture) delete (globalThis as any).capture; });
      return;
    }

    let raf = 0;
    let last = 0;
    let pending = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = clampDelta((now - last) / 1000, maxDelta);
      last = now;
      if (pending >= maxPending) return;
      step(dt);
      pending++;
      device.queue.onSubmittedWorkDone().then(() => pending--);
    };
    const start = () => {
      last = performance.now();
      raf = requestAnimationFrame(tick);
    };
    listen(document, "visibilitychange", () => {
      cancelAnimationFrame(raf);
      if (!document.hidden) start();
    });
    own(() => cancelAnimationFrame(raf));
    if (!document.hidden) start();
  };

  listen(window, "pagehide", destroy);
  boot().catch((e) => fail("fallback", e));
  return handle;
}
