import { mount } from "hephaestos-core/shell";
import { pointer } from "hephaestos-core/input";
import { createFluid } from "hephaestos-core/sim/fluid";
import { createBloom, createGpuTimer } from "hephaestos-core/passes";
import { bindGroup, fullscreenPass, fullscreenPipeline, groupLayout, packUniforms, uniformStruct } from "hephaestos-core/utils";
import { agx, hash, lens, luminance, srgb } from "hephaestos-core/wgsl";
import { filmLookup, filmTable } from "hephaestos-core/wgsl/film";
import { noiseTexture } from "hephaestos-core/wgsl/noise-texture";
import { landscape } from "./landscape";
import { search, settings, state, still } from "./controls";
import space from "./space.wgsl?raw";
import noise from "./noise.wgsl?raw";
import camera from "./camera.wgsl?raw";
import { bladeCount, depthFormat, field } from "./field";
import folds from "./folds.wgsl?raw";
import membrane from "./membrane.wgsl?raw";
import grade from "./grade.wgsl?raw";

const width = 3840, height = 2160;
const fluidHeight = 256;
const maxThickness = 1200;
const debug = search.has("debug");
const status = document.getElementById("status")!;
const uniforms = {
  ...settings,
  frame: [1, 1] as [number, number], size: [width, height] as [number, number], aim: [0, 0] as [number, number],
  shift: [0, 0] as [number, number], roll: [1, 0] as [number, number], time: 0,
};
const common = space + uniformStruct("Camera", uniforms) + lens + camera + `const restZ = 2.1; const maxThickness = ${maxThickness}.0;\n`;

mount(document.getElementById("stage")!, async (ctx) => {
  const { device, context, canvas, own, format, signal } = ctx;
  const hdr = device.features.has("rg11b10ufloat-renderable") ? "rg11b10ufloat" : "rgba16float";
  const { clouds, foliage, wood, canopy, random, tile } = await landscape(ctx, hdr);
  if (ctx.signal.aborted) return { draw() {} };
  const linear = device.createSampler({ minFilter: "linear", magFilter: "linear" });
  const film = device.createTexture({
    size: [384, 96], format: "rgba8unorm", usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  let filmIndex = 0, medium = 0;
  function coat() {
    if (filmIndex === settings.filmIndex && medium === settings.medium) return;
    ({ filmIndex, medium } = settings);
    device.queue.writeTexture({ texture: film }, filmTable({ film: filmIndex, medium, maxThickness, width: film.width, height: film.height }),
      { bytesPerRow: film.width * 4 }, [film.width, film.height]);
  }

  const uniform = device.createBuffer({ size: packUniforms(uniforms).byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const resources = [random, tile, uniform];
  const meadowLayout = groupLayout(device, ["tex", "sampler", "uniform", "tex", "tex", "sampler", "tex", "tex"], 3);
  const land = bindGroup(device, meadowLayout, [...resources, clouds, canopy, linear, wood, foliage]);
  const drawField = field(ctx, meadowLayout, hdr, common + noiseTexture + noise);
  const foldsLayout = groupLayout(device, ["tex", "sampler", "uniform", "tex", "sampler"]);
  const surface = fullscreenPipeline(device, foldsLayout, common + noiseTexture + noise + folds, [{ format: "rgba16float" }]);
  const fluid = createFluid(device, { scale: 1, settings: { force: 12, velocityDissipation: 1.2 } });
  const mouse = pointer(canvas, signal);
  canvas.style.touchAction = "none";
  const filmLayout = groupLayout(device, ["tex", "sampler", "uniform", "tex", "tex", "tex", "sampler", "tex", "depth"]);
  const veil = fullscreenPipeline(device, filmLayout, common + filmLookup + membrane, [{ format: hdr }]);
  const bloom = createBloom(device, { composite: false, levels: 6 });
  const gradeLayout = groupLayout(device, ["tex", "sampler", "uniform", "tex", "tex", "sampler"]);
  const output = fullscreenPipeline(device, gradeLayout, hash + agx + srgb + luminance + common + grade, [{ format }]);
  const timer = debug ? createGpuTimer(device) : undefined;
  const stats = { frames: 0, timings: timer?.timings, hdr, bladeCount };
  if (timer) {
    ctx.setPassTimings(timer.timings);
    Object.assign(globalThis, { veilStats: stats });
    own(() => Reflect.deleteProperty(globalThis, "veilStats"));
  }

  function targetsFor(w: number, h: number) {
    const textures: GPUTexture[] = [];
    function attachment(format: GPUTextureFormat, scale = 1) {
      const t = device.createTexture({
        size: [Math.ceil(w * scale), Math.ceil(h * scale)], format,
        usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      });
      textures.push(t);
      return t.createView();
    }
    const scene = attachment(hdr), depth = attachment(depthFormat);
    const ripples = attachment("rgba16float", 0.5), light = attachment(hdr);
    const step = h > 1350 ? 2 : 1;
    bloom.resize(Math.ceil(w / step), Math.ceil(h / step));
    const optics = bindGroup(device, filmLayout, [...resources, scene, ripples, film.createView(), linear, clouds, depth]);
    const finish = bindGroup(device, gradeLayout, [...resources, light, bloom.view!, linear]);
    return { w, h, scene, depth, ripples, light, optics, finish, destroy: () => textures.forEach((t) => t.destroy()) };
  }
  let frame: ReturnType<typeof targetsFor>;
  let time = 0, wind = 0, mutation = 0, revision = -1;
  own(() => {
    still.render = undefined;
    for (const resource of [frame, bloom, fluid, uniform, film, timer]) resource?.destroy();
  });

  function render(target: GPUCanvasContext, dt = 0) {
    const { width: w, height: h } = target.canvas;
    if (frame?.w !== w || frame.h !== h) {
      frame?.destroy();
      frame = targetsFor(w, h);
    }
    const { scene, depth, ripples, light, optics, finish } = frame;
    const aspect = w / h, scale = Math.min(1.7, 2.44 / aspect, Math.max(1, 1.15 / aspect));
    const { handheld, strength, bloomThreshold: threshold, bloomKnee: knee, bloomRadius: radius } = settings;
    const wave = (rate: number, phase = 0) => Math.sin(time * rate + phase);
    const roll = handheld * (0.0038 * wave(0.52) + 0.0015 * wave(1.73, 4) + 0.00042 * wave(7.6));
    const x = 0.009 * wave(0.43, 0.3) + 0.0031 * wave(1.18) + 0.00071 * wave(4.23, 1) + 0.00024 * wave(12.1);
    const y = 0.006 * wave(0.68, 0.9) + 0.0026 * wave(1.75, 4) + 0.00086 * wave(5.3) + 0.00021 * wave(13.7);
    Object.assign(uniforms, settings, {
      frame: [aspect * scale, -scale], size: [w, h], aim: [handheld*x, handheld*y],
      shift: [handheld*0.026*wave(0.53), handheld*0.014*wave(0.91, 2)], roll: [Math.cos(roll), Math.sin(roll)],
      time, wind, mutation, strength: state.view === "veil" ? strength : 0,
    });
    device.queue.writeBuffer(uniform, 0, packUniforms(uniforms));
    Object.assign(bloom.settings, { threshold, knee, radius });
    coat();
    const encoder = device.createCommandEncoder();
    if (dt) measure("fluid", () => {
      Object.assign(fluid.settings, { radius: settings.fluidRadius ** 2, curl: settings.fluidCurl, dyeDissipation: settings.fluidFade });
      // The dye is a displacement: the pointer drags it, the flow carries it, and it fades back to rest.
      fluid.encode(encoder, fluid.dyeView, undefined, { dt, pointer: mouse, color: [mouse.vx * 0.5 * dt, mouse.vy * 0.5 * dt, 0] });
    });
    const currents = bindGroup(device, foldsLayout, [...resources, fluid.dyeView, linear]);
    const pass = encoder.beginRenderPass({
      colorAttachments: [{ view: scene, loadOp: "clear", storeOp: "store" }],
      depthStencilAttachment: { view: depth, depthLoadOp: "clear", depthClearValue: 0, depthStoreOp: "store" },
      timestampWrites: timer?.timestampWrites("meadow"),
    });
    drawField(pass, land);
    pass.end();
    const display = target.getCurrentTexture().createView();
    function measure(name: string, draw: () => void) {
      if (timer) timer.measure(encoder, name, draw);
      else draw();
    }
    measure("folds", () => fullscreenPass(encoder, ripples, surface, currents));
    measure("film", () => fullscreenPass(encoder, light, veil, optics));
    measure("bloom", () => bloom.encode(encoder, light, display));
    measure("grade", () => fullscreenPass(encoder, display, output, finish));
    timer?.resolve(encoder);
    device.queue.submit([encoder.finish()]);
    timer?.read();
  }

  still.render = async () => {
    const image = new OffscreenCanvas(width, height);
    const target = image.getContext("webgpu")!;
    target.configure({ device, format });
    try {
      render(target);
      return await image.convertToBlob();
    } finally {
      target.unconfigure();
    }
  };

  return {
    resize(w, h) {
      fluid.resize(fluidHeight * w / h, fluidHeight);
      revision = -1;
    },
    draw(dt) {
      mouse.update(dt);
      if (state.playback === "paused" && revision === state.revision) return;
      revision = state.revision;
      if (state.playback === "playing") {
        time += dt;
        mutation += dt * settings.mutation;
        wind += dt * settings.wind;
      }
      render(context, state.playback === "playing" ? dt : 0);
      stats.frames++;
    },
  };
}, {
  finePixels: width * height, coarsePixels: width * height, adaptive: false, maxDelta: 1 / 24,
  fallback: "The Veil needs WebGPU. Open it in Chrome or Edge with hardware acceleration enabled.",
  onError: (error) => console.error(error.kind, error.context ?? error.message),
  onStatus: (value) => {
    status.hidden = value === "running" || value === "fallback";
    if (value === "lost") status.textContent = "Restoring the meadow…";
  },
  debug: () => import("./debug").then((m) => m.default),
});
