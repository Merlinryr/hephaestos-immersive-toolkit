// ?nogpu: tier B/C, ?nogl: tier C, ?lose: device loss every 3 s, ?debug: panel. Press L to toggle synthetic GPU load.
import { mount } from "@hephaestos/kit/shell";
import { parseGraph } from "@hephaestos/kit/graph";
import { fullscreenPass, fullscreenVS } from "@hephaestos/kit/utils";

const params = new URLSearchParams(location.search);
const q = location.search;
const loadCount = Number(params.get("load")) || 4000;
const loseMs = Number(params.get("lose")) || 3000;
if (q.includes("nogpu")) Object.defineProperty(navigator, "gpu", { value: undefined });
if (params.has("lose")) {
  const request = GPUAdapter.prototype.requestDevice;
  GPUAdapter.prototype.requestDevice = async function (d) {
    const device = await request.call(this, d);
    const lost = new Promise<GPUDeviceLostInfo>((r) => setTimeout(() => r({ reason: "unknown", message: "simulated loss" } as GPUDeviceLostInfo), loseMs));
    Object.defineProperty(device, "lost", { value: lost });
    return device;
  };
}

const graph = parseGraph({
  version: 1,
  nodes: [{ name: "main", type: "Renderer", stages: { draw: [{ name: "Load" }, { name: "Show" }] } }],
  output: "main",
  settings: { iterations: 0 },
  degrade: ["Load"],
}, ["Load", "Show"]);
addEventListener("keydown", (e) => {
  if (e.key === "l") graph.settings.iterations = graph.settings.iterations ? 0 : loadCount;
});

const app = document.getElementById("app")!;
const hud = document.getElementById("hud")!;
app.addEventListener("hephaestos:status", (e) => {
  const { status, tier, level, error } = (e as CustomEvent).detail;
  hud.textContent = `status ${status}  tier ${tier}  level ${level}${error ? `\n${error.kind}: ${error.message}` : ""}`;
});

mount(app, ({ device, context, format, shader, setGraph, own }) => {
  setGraph(graph);
  const module = shader(`${fullscreenVS}
@group(0) @binding(0) var<uniform> n: u32;
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  var x = p.x * 0.001;
  for (var i = 0u; i < n; i++) { x = fract(sin(x * 12.9898 + f32(i)) * 43758.5453); }
  return vec4f(0.1, 0.1 + x * 0.001, 0.15, 1.0);
}`, "production");
  const pipeline = device.createRenderPipeline({ layout: "auto", vertex: { module }, fragment: { module, targets: [{ format }] } });
  const buffer = device.createBuffer({ size: 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  own(() => buffer.destroy());
  const group = device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer } }] });
  return {
    draw() {
      device.queue.writeBuffer(buffer, 0, new Uint32Array([graph.isEnabled("Load") ? (graph.settings.iterations as number) : 0]));
      const encoder = device.createCommandEncoder();
      for (const { name } of graph.stages.draw) if (name === "Show") fullscreenPass(encoder, context.getCurrentTexture().createView(), pipeline, group);
      device.queue.submit([encoder.finish()]);
    },
  };
}, {
  webgl2: q.includes("nogl") ? undefined : ({ gl }) => {
    gl.clearColor(0.2, 0.1, 0.1, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
  },
  fallback: "WebGPU not supported (tier C)",
  onError: (error) => console.error(error),
  debug: () => import("@hephaestos/kit/debug"),
});
