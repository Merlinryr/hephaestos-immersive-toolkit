import { pointer } from "hephaestos-core/input";
import { createAo } from "hephaestos-core/passes/ao";
import { createBloom } from "hephaestos-core/passes/bloom";
import { createDof } from "hephaestos-core/passes/dof";
import { createFog } from "hephaestos-core/passes/fog";
import { createGrade } from "hephaestos-core/passes/grade";
import { createShadowMap, shadowPcf, shadowPcss, snapOrthoLightMatrix } from "hephaestos-core/passes/shadow";
import { createGpuTimer } from "hephaestos-core/passes/timing";
import { mount, type Scene, type SceneContext } from "hephaestos-core/shell";
import { createFluid, type Splat } from "hephaestos-core/sim/fluid";
import { createBrush } from "hephaestos-core/stylized/brush";
import { createRamp, stylizedLight } from "hephaestos-core/stylized/light";
import { createOutline } from "hephaestos-core/stylized/outline";
import { paintedSurface } from "hephaestos-core/stylized/surface";
import { bindGroup, bufferFrom, fullscreenPass, fullscreenPipeline, groupLayout, seededRandom } from "hephaestos-core/utils";
import { hash } from "hephaestos-core/wgsl";
import { createNoiseTexture, noiseTexture } from "hephaestos-core/wgsl/noise-texture";
import { wind, WIND_PERIOD } from "hephaestos-core/wgsl/wind";
import garden from "./garden.wgsl?raw";
import { flight, programme, STYLES, wisp, type Show, type Style } from "./show.ts";
import { view } from "./view.ts";
import wipeCode from "./wipe.wgsl?raw";

const HDR: GPUTextureFormat = "rgba16float";
const DEPTH: GPUTextureFormat = "depth32float";
const SAMPLES = 4;
const SUN = [0.52, 0.62, 0.59] as const;
const RADIUS = 8;
const GROUND = 7;
const TARGET = [0, 0.7, 0] as const;
const BLADES = 60_000;
const BLOCK_VERTICES = 6 * 12 * 12 * 6;
const SKY: Record<Style, [number, number, number]> = { natural: [0.42, 0.55, 0.72], painted: [0.72, 0.66, 0.50], cel: [0.30, 0.62, 0.85] };

// Center, corner radius, half size, yaw, linear color, moss
function blocks() {
  const random = seededRandom(7);
  const out: number[] = [0, -0.5, 0, 0.12, GROUND, 0.5, GROUND, 0, 0.11, 0.13, 0.05, 0];
  const add = (x: number, y: number, z: number, r: number, size: [number, number, number], yaw: number, color: [number, number, number], moss: number) =>
    out.push(x, y, z, r, ...size, yaw, ...color, moss);
  for (const [x, z, courses] of [[-1.5, -1.2, 8], [1.6, -1.6, 5]]) {
    for (let y = 0; y < courses; y++) for (let i = 0; i < 6; i++) {
      const a = ((i + (y % 2) / 2) / 6) * 2 * Math.PI;
      const tone = 0.26 + random() * 0.12;
      add(x + Math.cos(a) * 0.55, 0.14 + y * 0.28, z + Math.sin(a) * 0.55, 0.045, [0.13, 0.137, 0.28], a, [tone, tone * 0.93, tone * 0.82], 0.35);
    }
    add(x, courses * 0.28 + 0.1, z, 0.08, [0.85, 0.1, 0.85], 0.4, [0.42, 0.10, 0.045], 0.2);
  }
  for (let i = 0; i < 22; i++) {
    const a = random() * 2 * Math.PI, d = 2.2 + random() * 4, s = 0.12 + random() * 0.3, tone = 0.2 + random() * 0.14;
    add(Math.cos(a) * d, s * 0.5, Math.sin(a) * d, s * 0.6, [s * 1.25, s * 0.75, s], random() * 6, [tone, tone * 0.98, tone * 0.92], 0.7);
  }
  add(0.2, 0.45, 0.7, 0.45, [0.45, 0.45, 0.45], 0, [0.05, 0.22, 0.42], 0);
  add(1.2, 0.3, 1.1, 0.3, [0.3, 0.3, 0.3], 0, [0.55, 0.30, 0.05], 0);
  return new Float32Array(out);
}

/** Every style uses the same neutral passes with other settings. Only two of them add a stylized pass. */
function effects(device: GPUDevice, format: GPUTextureFormat, style: Style) {
  const depthOptions = { multisampled: true };
  const ao = createAo(device, { ...depthOptions, radius: 0.5, tint: style === "natural" ? [0, 0, 0] : [0.22, 0.10, 0.12] });
  const fog = createFog(device, { ...depthOptions, density: 0.008, falloff: 0.3, color: SKY[style], sunColor: [0.5, 0.35, 0.15] });
  const dof = createDof(device, { ...depthOptions, range: 1.2, aperture: style === "cel" ? 0 : 1.3, maxBlur: 0.012 });
  const bloom = createBloom(device, { intensity: 0.08 });
  const grade = createGrade(device, {
    format, tonemap: style === "cel" ? "neutral" : "agx", grain: 0.02, saturation: style === "natural" ? 1.1 : 1.25, contrast: 1.08,
    ...(style === "painted" && { shadowTint: [0.86, 0.95, 1.18], highlightTint: [1.08, 1.0, 0.88] }),
  });
  // Lines go first, so haze and blur cover them. Strokes go last, so they cover the blur.
  const passes = {
    ...(style === "cel" && { outline: createOutline(device, { ...depthOptions, distance: 14 }) }),
    ao, fog, dof, bloom,
    ...(style === "painted" && { brush: createBrush(device, { radius: 6 }) }),
  };
  return { passes, dof, grade };
}

const create = (show: Show) => async (ctx: SceneContext): Promise<Scene> => {
  const { device, context, canvas, format, signal, own } = ctx;
  const mouse = pointer(canvas, signal);

  const shadow = createShadowMap(device, { size: 2048 });
  const fluid = createFluid(device, { scale: 1, settings: { curl: 4, velocityDissipation: 1.2, radius: 0.004 } });
  fluid.resize(128, 128);
  const ramp = createRamp(device, [[0, [0.36, 0.40, 0.62]], [0.12, [0.66, 0.66, 0.72]], [0.45, [1, 0.96, 0.85]]], 0.06);
  const setup = device.createCommandEncoder();
  const noise = createNoiseTexture(device, setup);
  device.queue.submit([setup.finish()]);

  const timer = createGpuTimer(device);

  const frame = new Float32Array(44);
  const uniform = device.createBuffer({ size: frame.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const wipeUniform = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const data = blocks();
  const instances = bufferFrom(device, data, GPUBufferUsage.VERTEX);
  own(() => { for (const x of [shadow, fluid, ramp, noise, timer, uniform, wipeUniform, instances]) x.destroy(); });

  const frameLayout = groupLayout(device, ["uniform", "tex", "sampler"], 3);
  const lightLayout = groupLayout(device, ["depth", "compare", "nearest", "tex", "sampler", "tex"], 3);
  const module = ctx.shader([hash, noiseTexture, wind, shadowPcf, shadowPcss, stylizedLight, paintedSurface, garden].join("\n"), "garden");
  const layout = device.createPipelineLayout({ bindGroupLayouts: [frameLayout, lightLayout] });
  const buffers: GPUVertexBufferLayout[] = [{ arrayStride: 48, stepMode: "instance", attributes: [0, 1, 2].map((i) => ({ shaderLocation: i, offset: i * 16, format: "float32x4" as const })) }];
  const wipeLayout = groupLayout(device, ["tex", "tex", "tex", "sampler", "uniform"]);
  const wipePipeline = fullscreenPipeline(device, wipeLayout, noiseTexture + wipeCode, [{ format }]);
  const look = async (style: Style) => {
    const constants = { STYLE: STYLES.indexOf(style) };
    const main = (name: string, topology: GPUPrimitiveTopology, vertexBuffers: GPUVertexBufferLayout[]) => device.createRenderPipelineAsync({
      layout, primitive: { topology }, multisample: { count: SAMPLES },
      vertex: { module, entryPoint: `${name}VS`, buffers: vertexBuffers, constants },
      fragment: { module, entryPoint: `${name}FS`, targets: [{ format: HDR }], constants },
      depthStencil: { format: DEPTH, depthCompare: "less", depthWriteEnabled: true },
    });
    const [block, grass] = await Promise.all([main("block", "triangle-list", buffers), main("grass", "triangle-strip", [])]);
    const { passes, dof, grade } = effects(device, format, style);
    own(() => { for (const x of [grade, ...Object.values(passes)]) x.destroy(); });
    return { style, block, grass, passes, dof, grade };
  };
  const [caster, ...looks] = await Promise.all([
    device.createRenderPipelineAsync({
      layout: device.createPipelineLayout({ bindGroupLayouts: [frameLayout] }),
      vertex: { module, entryPoint: "casterVS", buffers },
      depthStencil: { format: DEPTH, depthCompare: "less", depthWriteEnabled: true },
    }),
    ...(show === "tour" ? STYLES : [show]).map(look),
  ]);
  const linear = device.createSampler({ magFilter: "linear", minFilter: "linear" });
  const frameGroup = bindGroup(device, frameLayout, [uniform, noise.view, noise.sampler]);
  const lightGroups = new Map<GPUTextureView, GPUBindGroup>();
  const lightGroup = (velocity: GPUTextureView) => {
    if (!lightGroups.has(velocity)) lightGroups.set(velocity, bindGroup(device, lightLayout, [shadow.view, shadow.compareSampler, shadow.depthSampler, ramp.view, linear, velocity]));
    return lightGroups.get(velocity)!;
  };

  const lightViewProj = snapOrthoLightMatrix([-SUN[0], -SUN[1], -SUN[2]], [0, 0, 0], RADIUS, shadow.size);
  const travel = [0, 0];
  let last: [number, number] | undefined;
  let textures: GPUTexture[] = [];
  let views: GPUTextureView[] = [];
  let wipeGroup: GPUBindGroup;
  let aspect = 1;
  own(() => { for (const t of textures) t.destroy(); });

  function render(encoder: GPUCommandEncoder, { style, block, grass, passes, dof, grade }: (typeof looks)[number], camera: ReturnType<typeof view>, eye: [number, number, number], time: number, target: GPUTextureView) {
    const [msaa, depth, a, b] = views;
    const pass = encoder.beginRenderPass({
      colorAttachments: [{ view: msaa, resolveTarget: a, clearValue: [...SKY[style], 1], loadOp: "clear", storeOp: "discard" }],
      depthStencilAttachment: { view: depth, depthClearValue: 1, depthLoadOp: "clear", depthStoreOp: "store" },
    });
    pass.setBindGroup(0, frameGroup);
    pass.setBindGroup(1, lightGroup(fluid.velocityView));
    pass.setPipeline(block);
    pass.setVertexBuffer(0, instances);
    pass.draw(BLOCK_VERTICES, data.length / 12);
    pass.setPipeline(grass);
    pass.draw(7, BLADES);
    pass.end();

    dof.settings.focus = Math.hypot(eye[0] - TARGET[0], eye[1] - TARGET[1], eye[2] - TARGET[2]) - 0.6;
    const params = { depth, invViewProj: camera.invViewProj, camera: eye, sunDir: SUN };
    let [src, dst] = [a, b];
    for (const [name, effect] of Object.entries(passes)) {
      timer.measure(encoder, name, () => effect.encode(encoder, src, dst, params as never));
      [src, dst] = [dst, src];
    }
    grade.encode(encoder, src, target, time);
  }

  return {
    resize(w, h) {
      aspect = w / h;
      for (const t of textures) t.destroy();
      const texture = (textureFormat: GPUTextureFormat, sampleCount: number) => device.createTexture({ size: [w, h], format: textureFormat, sampleCount, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
      textures = [texture(HDR, SAMPLES), texture(DEPTH, SAMPLES), texture(HDR, 1), texture(HDR, 1), ...(show === "tour" ? [texture(format, 1), texture(format, 1)] : [])];
      views = textures.map((t) => t.createView());
      if (show === "tour") wipeGroup = bindGroup(device, wipeLayout, [views[4], views[5], noise.view, noise.sampler, wipeUniform]);
      for (const { passes } of looks) for (const pass of Object.values(passes)) pass.resize(w, h);
    },
    draw(dt, time) {
      mouse.update(dt);
      const eye = flight(show === "tour" ? time : 0);
      const camera = view(eye, TARGET, 0.75, aspect);
      for (const i of [0, 1]) travel[i] = (travel[i] + [0.9, 0.43][i] * 1.1 * dt) % WIND_PERIOD;
      frame.set(camera.viewProj, 0);
      frame.set(lightViewProj, 16);
      frame.set([...eye, time, ...SUN, (2 * RADIUS) / shadow.size, ...travel, 0.9, 0.43], 32);
      device.queue.writeBuffer(uniform, 0, frame);

      const hit = camera.ground(mouse.x, mouse.y).map((v) => v / GROUND / 2 + 0.5) as [number, number];
      const moved = last ? [hit[0] - last[0], hit[1] - last[1]] : [0, 0];
      last = hit;
      const splats: Splat[] = Math.hypot(moved[0], moved[1]) > 1e-5 && mouse.vx + mouse.vy !== 0 ? [{ x: hit[0], y: hit[1], dx: moved[0] / Math.max(dt, 1e-3), dy: moved[1] / Math.max(dt, 1e-3), color: [0, 0, 0] }] : [];
      if (show === "tour") splats.push({ ...wisp(time), color: [0, 0, 0] });

      const encoder = device.createCommandEncoder();
      fluid.encode(encoder, views[2], undefined, { dt, splats });
      shadow.encode(encoder, (pass) => {
        pass.setPipeline(caster);
        pass.setBindGroup(0, frameGroup);
        pass.setVertexBuffer(0, instances);
        pass.draw(BLOCK_VERTICES, data.length / 12);
      }, undefined);
      const screen = context.getCurrentTexture().createView();
      const { from, to, wipe } = programme(show, time);
      const shown = (style: Style) => looks.find((l) => l.style === style)!;
      if (wipe > 0) {
        render(encoder, shown(from), camera, eye, time, views[4]);
        render(encoder, shown(to), camera, eye, time, views[5]);
        device.queue.writeBuffer(wipeUniform, 0, new Float32Array([wipe * wipe * (3 - 2 * wipe), aspect, 0, 0]));
        fullscreenPass(encoder, screen, wipePipeline, wipeGroup);
      } else render(encoder, shown(from), camera, eye, time, screen);
      timer.resolve(encoder);
      device.queue.submit([encoder.finish()]);
      timer.read();
      ctx.setPassTimings(timer.timings);
    },
  };
};

const query = new URLSearchParams(location.search).get("style") as Style;
const show: Show = STYLES.includes(query) ? query : matchMedia("(prefers-reduced-motion: reduce)").matches ? "natural" : "tour";
document.querySelector(`a[data-show="${show}"]`)?.setAttribute("aria-current", "true");
const app = document.getElementById("app")!;
const handle = mount(app, create(show), {
  onStatus: (status) => { document.body.dataset.status = status; },
  onError: (error) => console.error(error),
  debug: () => import("hephaestos-core/debug"),
});
Object.assign(window, { handle });
