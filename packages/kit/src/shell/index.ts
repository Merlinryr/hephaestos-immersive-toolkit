import { createDevicePool } from "./device.ts";
import { createQuality, type QualityState } from "./quality.ts";
import { checkShader, clampDelta, pixelRatio } from "../utils/index.ts";
import type { Graph } from "../graph/index.ts";

export { createQuality } from "./quality.ts";
export type { QualityOptions, QualityState } from "./quality.ts";

export type Status = "loading" | "running" | "degraded" | "lost" | "fallback";
export type Tier = "A" | "B" | "C";
export type KitError = { kind: "device-lost" | "uncaptured" | "shader" | "boot"; message: string; context?: string; cause?: unknown };
export type StatusDetail = { status: Status; tier: Tier; level: number; error?: KitError };

export interface SceneContext {
  device: GPUDevice;
  context: GPUCanvasContext;
  canvas: HTMLCanvasElement;
  format: GPUTextureFormat;
  signal: AbortSignal;
  own: (fn: () => void) => void;
  shader: (code: string, label?: string) => GPUShaderModule;
  setGraph: (graph: Graph) => void;
  setPassTimings: (timings: Record<string, number>) => void;
}

export interface WebGL2Context {
  gl: WebGL2RenderingContext;
  canvas: HTMLCanvasElement;
  signal: AbortSignal;
  own: (fn: () => void) => void;
}

export interface Scene {
  draw(dt: number, time: number): void;
  resize?(width: number, height: number): void;
}

export interface MountHandle {
  destroy(): void;
  readonly status: Status;
  readonly tier: Tier;
  readonly time: number;
  readonly frameMs: number;
  readonly quality: QualityState | undefined;
  readonly graph: Graph | undefined;
  readonly passTimings: Record<string, number>;
  readonly canvas: HTMLCanvasElement | undefined;
  readonly capture: { frame(): Promise<void> } | undefined;
}

export interface DebugModule {
  attach(handle: MountHandle, signal: AbortSignal): unknown;
}

export interface MountOptions {
  coarsePixels?: number;
  finePixels?: number;
  maxDelta?: number;
  maxPending?: number;
  maxRetries?: number;
  capture?: boolean;
  adaptive?: boolean;
  size?: readonly [number, number];
  graph?: Graph;
  fallback?: string;
  webgl2?: (ctx: WebGL2Context) => void | Promise<void>;
  debug?: () => Promise<DebugModule>;
  onStatus?: (status: Status, error?: KitError) => void;
  onError?: (error: KitError) => void;
}

const OPTIONAL_FEATURES: GPUFeatureName[] = ["timestamp-query", "rg11b10ufloat-renderable", "texture-compression-bc", "texture-compression-astc", "texture-compression-etc2"];
const acquire = createDevicePool(async () => {
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: "high-performance" });
  const requiredFeatures = adapter ? OPTIONAL_FEATURES.filter((f) => adapter.features.has(f)) : [];
  return adapter && adapter.requestDevice({ requiredFeatures });
});

const STEP = 1 / 60;

export function mount(
  element: HTMLElement,
  scene: (ctx: SceneContext) => Scene | Promise<Scene>,
  opts: MountOptions = {},
): MountHandle {
  const { coarsePixels = 0.95e6, finePixels = 1.85e6, maxDelta = 0.1, maxPending = 2, maxRetries = 2, onStatus, onError } = opts;
  const owned = element instanceof HTMLCanvasElement;
  const abort = new AbortController();
  const { signal } = abort;
  const listen = (target: EventTarget, type: string, fn: EventListener, s = signal) => {
    target.addEventListener(type, fn, { signal: s });
  };
  const captureMode = opts.capture ?? location.search.includes("capture");
  let status: Status = "loading";
  let tier: Tier = "A";
  let time = 0;
  let frames = 0;
  let frameMs = 0;
  let retries = 0;
  let graph = opts.graph;
  let passTimings: Record<string, number> = {};
  let quality: ReturnType<typeof createQuality> | undefined;
  let canvas: HTMLCanvasElement | undefined;
  let capture: { frame(): Promise<void> } | undefined;
  // one session per GPU attempt: device loss tears it down without ending the mount
  let session: { abort: AbortController; cleanup: (() => void)[] } | undefined;

  const set = (next: Status, error?: KitError) => {
    status = next;
    element.dataset.status = next;
    element.dataset.tier = tier;
    const detail: StatusDetail = { status, tier, level: quality?.state.level ?? 0, error };
    element.dispatchEvent(new CustomEvent("hephaestos:status", { bubbles: true, detail }));
    onStatus?.(next, error);
  };
  const report = (error: KitError) => onError?.(error);
  const open = () => {
    const s = { abort: new AbortController(), cleanup: [] as (() => void)[] };
    abort.signal.addEventListener("abort", () => close(s), { once: true });
    return (session = s);
  };
  const close = (s = session) => {
    if (!s || s.abort.signal.aborted) return;
    s.abort.abort();
    while (s.cleanup.length) s.cleanup.pop()!();
    if (session === s) session = undefined;
  };
  const destroy = () => {
    if (signal.aborted) return;
    abort.abort();
    if (!owned) element.replaceChildren();
  };
  const makeCanvas = () => {
    if (owned) return element;
    const c = document.createElement("canvas");
    c.style.cssText = "display:block;width:100%;height:100%";
    element.replaceChildren(c);
    return c;
  };

  const handle: MountHandle = {
    destroy,
    get status() { return status; },
    get tier() { return tier; },
    get time() { return time; },
    get frameMs() { return frameMs; },
    get quality() { return quality?.state; },
    get graph() { return graph; },
    get passTimings() { return passTimings; },
    get canvas() { return canvas; },
    get capture() { return capture; },
  };

  const fallback = async (error?: KitError) => {
    if (signal.aborted) return;
    close();
    if (opts.webgl2) {
      const s = open();
      canvas = makeCanvas();
      const gl = canvas.getContext("webgl2");
      try {
        if (!gl) throw new Error("WebGL2 not supported");
        tier = "B";
        await opts.webgl2({ gl, canvas, signal: s.abort.signal, own: (fn) => void s.cleanup.push(fn) });
        if (!signal.aborted) set("fallback", error);
        return;
      } catch (cause) {
        report({ kind: "boot", message: "WebGL2 tier failed", cause });
        close(s);
      }
    }
    tier = "C";
    canvas = undefined;
    if (!owned) element.textContent = opts.fallback ?? "WebGPU not supported";
    set("fallback", error);
  };

  const lost = (info: unknown) => {
    if (signal.aborted) return;
    const error: KitError = { kind: "device-lost", message: (info as GPUDeviceLostInfo)?.message ?? "device lost", cause: info };
    report(error);
    close();
    if (retries++ >= maxRetries) return void fallback(error);
    set("lost", error);
    setTimeout(() => start().catch(failBoot), Math.min(250 * retries, 5000));
  };

  const start = async () => {
    if (signal.aborted) return;
    if (!navigator.gpu) return fallback();
    const s = open();
    const own = (fn: () => void) => void s.cleanup.push(fn);
    const live = s.abort.signal;
    const lease = await acquire(lost);
    if (!lease) return fallback();
    if (live.aborted) return lease.release();
    own(lease.release);
    const { device } = lease;
    listen(device, "uncapturederror", (e) => {
      const cause = (e as GPUUncapturedErrorEvent).error;
      report({ kind: "uncaptured", message: cause.message, cause });
    }, live);

    tier = "A";
    canvas = makeCanvas();
    const c = canvas;
    const context = c.getContext("webgpu")!;
    const format = navigator.gpu.getPreferredCanvasFormat();
    context.configure({ device, format, alphaMode: "opaque" });
    if (!owned) own(() => context.unconfigure());

    const shader = (code: string, label?: string) => {
      const module = device.createShaderModule({ code, label });
      checkShader(module, label).then((errs) => {
        if (errs.length) report({ kind: "shader", message: errs[0], context: errs.join("\n") });
      });
      return module;
    };
    const sc = await scene({ device, context, canvas: c, format, signal: live, own, shader, setGraph: (g) => void (graph = g), setPassTimings: (t) => void (passTimings = t) });
    if (live.aborted) return;

    const coarse = matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 0;
    const budget = coarse ? coarsePixels : finePixels;
    const resize = () => {
      if (opts.size) [c.width, c.height] = opts.size;
      else {
        const { clientWidth: w, clientHeight: h } = element;
        const r = pixelRatio(w, h, devicePixelRatio, budget) * (quality?.state.scale ?? 1);
        c.width = Math.max(1, Math.round(w * r));
        c.height = Math.max(1, Math.round(h * r));
      }
      sc.resize?.(c.width, c.height);
    };
    const ro = new ResizeObserver(resize);
    ro.observe(element);
    own(() => ro.disconnect());
    resize();

    const step = (dt: number) => {
      sc.draw(dt, time);
      time += dt;
    };
    const stepFixed = () => {
      step(STEP);
      time = ++frames * STEP;
    };

    if (captureMode) {
      set("running");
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

    quality ??= opts.adaptive === false ? undefined : createQuality({ degrade: graph?.degrade });
    const apply = (q: QualityState) => {
      for (const name of graph?.degrade ?? []) graph!.setEnabled(name, !q.disabledSteps.includes(name));
      resize();
      set(q.degraded ? "degraded" : "running");
    };
    if (quality?.state.degraded) apply(quality.state);
    else set("running");

    let raf = 0;
    let last = 0;
    let pending = 0;
    const settle = () => void pending--;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (pending >= maxPending) return;
      frameMs = now - last;
      const dt = clampDelta(frameMs / 1000, maxDelta);
      last = now;
      const q = quality?.sample(frameMs);
      if (q) apply(q);
      step(dt);
      pending++;
      device.queue.onSubmittedWorkDone().then(settle, settle); // rejects on device loss
    };
    const run = () => {
      last = performance.now();
      raf = requestAnimationFrame(tick);
    };
    listen(document, "visibilitychange", () => {
      cancelAnimationFrame(raf);
      if (!document.hidden) run();
    }, live);
    own(() => cancelAnimationFrame(raf));
    if (!document.hidden) run();
  };

  const failBoot = (cause: unknown) => {
    const error: KitError = { kind: "boot", message: String((cause as Error)?.message ?? cause), cause };
    report(error);
    return fallback(error);
  };

  listen(window, "pagehide", destroy);
  set("loading");
  const booted = start().catch(failBoot);
  // after boot so the panel sees the graph set by the scene
  if (opts.debug && location.search.includes("debug")) {
    booted.then(opts.debug).then((m) => signal.aborted || m.attach(handle, signal), (cause) => report({ kind: "boot", message: "debug panel failed", cause }));
  }
  return handle;
}
