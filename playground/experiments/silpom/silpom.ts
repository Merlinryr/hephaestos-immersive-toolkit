import { mount } from "hephaestos-core/shell";
import { clamp, damp, orbitAngles, orbitEye, pointer } from "hephaestos-core/input";
import { createGpuTimer } from "hephaestos-core/passes/timing";
import { bindGroup, fullscreenPass, fullscreenPipeline, groupLayout, packUniforms, uniformStruct, type Uniforms } from "hephaestos-core/utils";
import { agx, hash, luminance, srgb } from "hephaestos-core/wgsl";
import { createMaterial, size, tile, topLevel } from "./bake";
import { look, material } from "./settings";
import march from "./march.wgsl?raw";
import present from "./present.wgsl?raw";
import shade from "./shade.wgsl?raw";
import shell from "./shell.wgsl?raw";

// Arc half-lengths. x + z must be a multiple of tile / 4 so that the stones close around the body.
const roundedBox = (half: number[], radius: number) => {
  const [x, y, z] = half.map((h) => h - radius * Math.PI / 4);
  return { shape: [x, y, z, radius], reach: Math.hypot(x + radius, z + radius) };
};
const bodies = {
  sphere: { shape: [0, 0, 0, 0], reach: 1 },
  cube: roundedBox([tile / 4, tile / 4, tile / 4], 0.24),
  wall: roundedBox([tile * 0.75 - 0.3, tile / 3, 0.3], 0.24),
};

const search = new URLSearchParams(location.search);
const samples = 64;
const movingPixels = 1920 * 1080; // full resolution comes back when the view is still
const reference = search.has("reference"); // brute-force march, the ground truth of test/silpom.mjs
const stage = document.getElementById("stage")!;
const status = document.getElementById("status")!;
const slider = document.querySelector<HTMLInputElement>("#split")!;
const shapes = document.querySelector("fieldset")!;

const divide = () => document.documentElement.style.setProperty("--split", slider.value);
slider.addEventListener("input", divide);
divide();

const uniforms = {
  ...look,
  eye: [0, 0, 0, 0], sun: [0, 0, 0, 0], body: [0, 0, 0, 0], size: [1, 1], frame: [1, 1], jitter: [0, 0],
  index: 0,
} satisfies Uniforms;
const common = `${hash}${uniformStruct("Scene", uniforms)}
const size = ${size}.0; const tile = ${tile}; const topLevel = ${topLevel}.0;
const reference = ${reference};\n`;

mount(stage, async (ctx) => {
  const { device, context, canvas, format, own, signal } = ctx;
  const { maps, render } = await createMaterial(ctx);
  if (signal.aborted) return { draw() {} };
  const buffer = device.createBuffer({ size: packUniforms(uniforms).byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const linear = device.createSampler({ minFilter: "linear", magFilter: "linear", mipmapFilter: "linear", addressModeU: "repeat", addressModeV: "repeat" });
  const nearest = device.createSampler({ addressModeU: "repeat", addressModeV: "repeat" });
  const sceneLayout = groupLayout(device, ["uniform", "sampler", "tex", "tex", "tex", "tex", "tex", "sampler"]);
  const scene = bindGroup(device, sceneLayout, [buffer, linear, ...maps, nearest]);
  const hdr = "rgba16float";
  // Running mean: the blend constant is 1 / sample count.
  const mean: GPUBlendComponent = { srcFactor: "constant", dstFactor: "one-minus-constant" };
  const technique = (entry: string) =>
    fullscreenPipeline(device, sceneLayout, common + shell + march + shade, [{ format: hdr, blend: { color: mean, alpha: mean } }], entry);
  const pom = technique("pom"), silpom = technique("silpom");
  const presentLayout = groupLayout(device, ["uniform", "tex", "sampler"]);
  const output = fullscreenPipeline(device, presentLayout, common + agx + srgb + luminance + present, [{ format }]);
  const timer = search.has("debug") ? createGpuTimer(device) : undefined;
  if (timer) ctx.setPassTimings(timer.timings);

  const mouse = pointer(canvas, signal);
  canvas.style.touchAction = "none";
  const goal = { yaw: 0.45, pitch: 0.22, zoom: 1 };
  const camera = { ...goal };
  let grab: [number, number] | undefined;
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    goal.zoom = clamp(goal.zoom * Math.exp(e.deltaY * 0.001), 0.3, 1.6);
  }, { passive: false, signal });

  let light: GPUTexture | undefined;
  let finish: GPUBindGroup;
  let shown = "";
  let baked = "";
  let count = 0;
  let scale = 1;
  let still = 0; // seconds since the last change
  own(() => { light?.destroy(); buffer.destroy(); timer?.destroy(); });

  function move(dt: number) {
    if (mouse.press === "down") {
      if (grab) Object.assign(goal, orbitAngles(goal.yaw, goal.pitch, mouse.px - grab[0], mouse.py - grab[1], 0.005));
      grab = [mouse.px, mouse.py];
    } else grab = undefined;
    for (const key of ["yaw", "pitch", "zoom"] as const) {
      const next = damp(camera[key], goal[key], 12, dt);
      camera[key] = Math.abs(next - goal[key]) < 1e-4 ? goal[key] : next;
    }
  }

  return {
    resize(w, h) {
      light?.destroy();
      light = device.createTexture({ size: [w, h], format: hdr, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
      finish = bindGroup(device, presentLayout, [buffer, light.createView(), linear]);
      shown = "";
    },
    draw(dt) {
      move(dt);
      const { width: w, height: h } = canvas;
      const { shape, reach } = bodies[shapes.querySelector<HTMLInputElement>(":checked")!.value as keyof typeof bodies];
      const stones = JSON.stringify(material);
      if (stones !== baked) render();
      baked = stones;
      const degree = Math.PI / 180, aspect = w / h;
      const fit = camera.zoom * 0.265 * Math.max(1, 1.1 * reach / aspect);
      Object.assign(uniforms, look, {
        eye: [...orbitEye([0, 0, 0], camera.yaw, camera.pitch, 4.4), 0],
        sun: [...orbitEye([0, 0, 0], look.azimuth * degree, look.elevation * degree, 1), 0],
        body: shape, size: [w, h], frame: [fit * aspect, fit], jitter: [0, 0], index: 0,
      });
      const state = `${slider.value} ${stones} ${packUniforms(uniforms)}`;
      still = state === shown ? still + dt : 0;
      const next = still > 0.15 ? 1 : Math.min(1, Math.sqrt(movingPixels / (w * h)));
      if (!still || next !== scale) count = 0;
      scale = next;
      shown = state;
      if (count === samples) return;
      const width = Math.round(w * scale), height = Math.round(h * scale);
      const split = Math.round(width * slider.valueAsNumber);
      Object.assign(uniforms, { size: [width, height], index: count, jitter: [(0.5 + count * 0.7548777) % 1 - 0.5, (0.5 + count * 0.5698403) % 1 - 0.5] });
      device.queue.writeBuffer(buffer, 0, packUniforms(uniforms));

      const encoder = device.createCommandEncoder();
      const halves = [["pom", pom, 0, split], ["silpom", silpom, split, width - split]] as const;
      for (const [name, pipeline, x, span] of halves) {
        if (!span) continue;
        const pass = encoder.beginRenderPass({
          colorAttachments: [{ view: light!.createView(), loadOp: count || x ? "load" : "clear", storeOp: "store" }],
          timestampWrites: timer?.timestampWrites(name),
        });
        pass.setPipeline(pipeline);
        pass.setBindGroup(0, scene);
        pass.setBlendConstant(Array(4).fill(1 / (count + 1)));
        pass.setViewport(0, 0, width, height, 0, 1);
        pass.setScissorRect(x, 0, span, height);
        pass.draw(3);
        pass.end();
      }
      fullscreenPass(encoder, context.getCurrentTexture().createView(), output, finish);
      timer?.resolve(encoder);
      device.queue.submit([encoder.finish()]);
      timer?.read();
      stage.dataset.samples = String(++count);
    },
  };
}, {
  finePixels: 3840 * 2160, coarsePixels: 1.5e6, adaptive: false,
  fallback: "This scene needs WebGPU. Open it in Chrome or Edge with hardware acceleration enabled.",
  onError: (error) => console.error(error.kind, error.context ?? error.message),
  onStatus: (value) => {
    status.hidden = value === "running" || value === "fallback";
    document.body.dataset.status = value;
  },
  debug: () => import("./debug").then((m) => m.default),
});
