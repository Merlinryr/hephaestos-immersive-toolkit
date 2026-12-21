import { bindGroup, fullscreenPass, fullscreenPipeline, groupLayout, workgroups } from "../utils/index.ts";
import type { PointerState } from "../input/pointer.ts";
import type { Pass } from "../passes/types.ts";

export const MAX_SPLATS = 8;

export const fluidShader = /* wgsl */ `
struct Splat { pos: vec2f, force: vec2f, color: vec3f, radius: f32 }
struct FluidU { dt: f32, curl: f32, velDiss: f32, dyeDiss: f32, aspect: f32, count: u32, _p0: f32, _p1: f32, splats: array<Splat, ${MAX_SPLATS}> }
@group(0) @binding(0) var a: texture_2d<f32>;
@group(0) @binding(1) var b: texture_2d<f32>;
@group(0) @binding(2) var lin: sampler;
@group(0) @binding(3) var out: texture_storage_2d<rgba16float, write>;
@group(0) @binding(4) var<uniform> u: FluidU;

fn ld(t: texture_2d<f32>, p: vec2i) -> vec4f {
  return textureLoad(t, clamp(p, vec2i(0), vec2i(textureDimensions(t)) - 1), 0);
}
fn uvOf(p: vec2i) -> vec2f { return (vec2f(p) + 0.5) / vec2f(textureDimensions(out)); }
fn splat(uv: vec2f, dye: bool) -> vec3f {
  var s = vec3f(0.0);
  for (var i = 0u; i < min(u.count, ${MAX_SPLATS}u); i++) {
    let sp = u.splats[i];
    var d = uv - sp.pos;
    d.x *= u.aspect;
    let g = exp(-dot(d, d) / max(sp.radius, 1e-6));
    s += g * select(vec3f(sp.force, 0.0), sp.color, dye);
  }
  return s;
}
fn inside(id: vec3u) -> bool { return all(id.xy < textureDimensions(out)); }

@compute @workgroup_size(8, 8) fn curl(@builtin(global_invocation_id) id: vec3u) {
  if (!inside(id)) { return; }
  let p = vec2i(id.xy);
  let c = 0.5 * ((ld(a, p + vec2i(1, 0)).y - ld(a, p - vec2i(1, 0)).y) - (ld(a, p + vec2i(0, 1)).x - ld(a, p - vec2i(0, 1)).x));
  textureStore(out, p, vec4f(c, 0.0, 0.0, 1.0));
}
@compute @workgroup_size(8, 8) fn vorticity(@builtin(global_invocation_id) id: vec3u) {
  if (!inside(id)) { return; }
  let p = vec2i(id.xy);
  let l = abs(ld(b, p - vec2i(1, 0)).x); let r = abs(ld(b, p + vec2i(1, 0)).x);
  let t = abs(ld(b, p + vec2i(0, 1)).x); let bo = abs(ld(b, p - vec2i(0, 1)).x);
  var f = 0.5 * vec2f(t - bo, r - l);
  f = f / (length(f) + 1e-5) * u.curl * ld(b, p).x * vec2f(1.0, -1.0);
  let v = ld(a, p).xy + (f + splat(uvOf(p), false).xy) * u.dt;
  textureStore(out, p, vec4f(clamp(v, vec2f(-1e4), vec2f(1e4)), 0.0, 1.0));
}
@compute @workgroup_size(8, 8) fn divergence(@builtin(global_invocation_id) id: vec3u) {
  if (!inside(id)) { return; }
  let p = vec2i(id.xy);
  let d = 0.5 * (ld(a, p + vec2i(1, 0)).x - ld(a, p - vec2i(1, 0)).x + ld(a, p + vec2i(0, 1)).y - ld(a, p - vec2i(0, 1)).y);
  textureStore(out, p, vec4f(d, 0.0, 0.0, 1.0));
}
@compute @workgroup_size(8, 8) fn jacobi(@builtin(global_invocation_id) id: vec3u) {
  if (!inside(id)) { return; }
  let p = vec2i(id.xy);
  let s = ld(a, p - vec2i(1, 0)).x + ld(a, p + vec2i(1, 0)).x + ld(a, p - vec2i(0, 1)).x + ld(a, p + vec2i(0, 1)).x;
  textureStore(out, p, vec4f((s - ld(b, p).x) * 0.25, 0.0, 0.0, 1.0));
}
@compute @workgroup_size(8, 8) fn gradient(@builtin(global_invocation_id) id: vec3u) {
  if (!inside(id)) { return; }
  let p = vec2i(id.xy);
  let g = 0.5 * vec2f(ld(a, p + vec2i(1, 0)).x - ld(a, p - vec2i(1, 0)).x, ld(a, p + vec2i(0, 1)).x - ld(a, p - vec2i(0, 1)).x);
  textureStore(out, p, vec4f(ld(b, p).xy - g, 0.0, 1.0));
}
// semi-Lagrangian: velocity a in texels/s, quantity b sampled bilinearly at the back-traced point
fn advect(p: vec2i, diss: f32) -> vec4f {
  let back = uvOf(p) - u.dt * ld(a, p).xy / vec2f(textureDimensions(b));
  return textureSampleLevel(b, lin, back, 0.0) / (1.0 + diss * u.dt);
}
@compute @workgroup_size(8, 8) fn advectVelocity(@builtin(global_invocation_id) id: vec3u) {
  if (!inside(id)) { return; }
  textureStore(out, vec2i(id.xy), vec4f(advect(vec2i(id.xy), u.velDiss).xy, 0.0, 1.0));
}
@compute @workgroup_size(8, 8) fn advectDye(@builtin(global_invocation_id) id: vec3u) {
  if (!inside(id)) { return; }
  let p = vec2i(id.xy);
  let c = advect(p, u.dyeDiss).rgb + splat(uvOf(p), true);
  textureStore(out, p, vec4f(min(c, vec3f(1e3)), 1.0));
}`;

const DISPLAY = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var dye: texture_2d<f32>;
@group(0) @binding(2) var lin: sampler;
@fragment fn fs(in: VsOut) -> @location(0) vec4f {
  return vec4f(textureSampleLevel(src, lin, in.uv, 0.0).rgb + textureSampleLevel(dye, lin, in.uv, 0.0).rgb, 1.0);
}`;

type Vec3 = readonly [number, number, number];
// x, y in uv (0..1, y down); dx, dy in uv per second
export interface Splat { x: number; y: number; dx: number; dy: number; color: Vec3; radius?: number }
export interface FluidSettings { curl: number; velocityDissipation: number; dyeDissipation: number; pressureIterations: number; radius: number; force: number }
export interface FluidParams { dt: number; timeScale?: number; pointer?: PointerState; color?: Vec3; splats?: Splat[] }
export interface FluidOptions { scale?: number; format?: GPUTextureFormat; settings?: Partial<FluidSettings> }
export interface Fluid extends Pass<GPUTextureView, GPUTextureView | undefined, FluidParams> {
  readonly settings: FluidSettings;
  readonly velocityView: GPUTextureView;
  readonly dyeView: GPUTextureView;
  readonly size: readonly [number, number];
}

export const fluidSize = (w: number, h: number, scale: number) => [Math.max(8, Math.round(w * scale)), Math.max(8, Math.round(h * scale))] as const;
export const fluidDispatch = (w: number, h: number) => [workgroups(w, 8), workgroups(h, 8)] as const;

export const pointerSplat = (p: PointerState, color: Vec3): Splat | undefined =>
  p.press === "down" || Math.hypot(p.vx, p.vy) > 1e-3
    ? { x: p.x * 0.5 + 0.5, y: p.y * 0.5 + 0.5, dx: p.vx * 0.5, dy: p.vy * 0.5, color }
    : undefined;

const KERNELS = ["curl", "vorticity", "divergence", "jacobi", "gradient", "advectVelocity", "advectDye"] as const;

export function createFluid(device: GPUDevice, { scale = 0.25, format = "rgba16float", settings: init }: FluidOptions = {}): Fluid {
  const settings: FluidSettings = { curl: 20, velocityDissipation: 0.2, dyeDissipation: 0.8, pressureIterations: 20, radius: 0.0015, force: 1, ...init };
  const layout = groupLayout(device, ["tex", "tex", "sampler", "image", "uniform"], 4);
  const module = device.createShaderModule({ code: fluidShader });
  const pl = device.createPipelineLayout({ bindGroupLayouts: [layout] });
  const pipes = Object.fromEntries(KERNELS.map((entryPoint) => [entryPoint, device.createComputePipeline({ layout: pl, compute: { module, entryPoint } })])) as Record<(typeof KERNELS)[number], GPUComputePipeline>;
  const showLayout = groupLayout(device, ["tex", "tex", "sampler"]);
  const show = fullscreenPipeline(device, showLayout, DISPLAY, [{ format }]);
  const lin = device.createSampler({ magFilter: "linear", minFilter: "linear" });
  const data = new ArrayBuffer(32 + MAX_SPLATS * 32);
  const f32 = new Float32Array(data);
  const u32 = new Uint32Array(data);
  const buffer = device.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  let textures: GPUTexture[] = [];
  let size: readonly [number, number] = [8, 8];
  let views: GPUTextureView[] = [];
  let steps: [GPUBindGroup[], GPUBindGroup[]] = [[], []];
  let jacobi: GPUBindGroup[] = [];
  let parity = 0;
  let shown: [GPUTextureView, GPUTextureView, GPUBindGroup] | undefined;
  const group = (a: GPUTextureView, b: GPUTextureView, out: GPUTextureView) => bindGroup(device, layout, [a, b, lin, out, buffer]);
  const pick = (p: number) => ({ vel: views[p], velOut: views[1 - p], dye: views[2 + p], dyeOut: views[3 - p] });
  return {
    settings,
    get velocityView() { return pick(parity).vel; },
    get dyeView() { return pick(parity).dye; },
    get size() { return size; },
    resize(w, h) {
      for (const t of textures) t.destroy();
      size = fluidSize(w, h, scale);
      // velA velB dyeA dyeB pressureA pressureB divergence curl
      textures = Array.from({ length: 8 }, () => device.createTexture({ size, format: "rgba16float", usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING }));
      views = textures.map((t) => t.createView());
      const [pA, pB, div, curl] = views.slice(4);
      steps = [0, 1].map((p) => {
        const { vel, velOut, dye, dyeOut } = pick(p);
        return [group(vel, vel, curl), group(vel, curl, velOut), group(velOut, velOut, div), group(pA, velOut, vel), group(vel, vel, velOut), group(velOut, dye, dyeOut)];
      }) as [GPUBindGroup[], GPUBindGroup[]];
      jacobi = [group(pA, div, pB), group(pB, div, pA)];
      parity = 0;
      shown = undefined;
    },
    encode(encoder, src, dst, params) {
      const dt = Math.min(params?.dt ?? 1 / 60, 1 / 30) * (params?.timeScale ?? 1);
      const [w, h] = size;
      const splats = [...(params?.splats ?? [])];
      const ps = params?.pointer && pointerSplat(params.pointer, params.color ?? [0.8, 0.3, 1]);
      if (ps) splats.push(ps);
      f32.set([dt, settings.curl, settings.velocityDissipation, settings.dyeDissipation, w / h]);
      u32[5] = Math.min(splats.length, MAX_SPLATS);
      splats.slice(0, MAX_SPLATS).forEach((s, i) => f32.set([s.x, s.y, s.dx * w * settings.force, s.dy * h * settings.force, ...s.color, s.radius ?? settings.radius], 8 + i * 8));
      device.queue.writeBuffer(buffer, 0, data);
      const [gx, gy] = fluidDispatch(w, h);
      const [curl, vort, div, grad, advV, advD] = steps[parity];
      const pass = encoder.beginComputePass();
      const run = (pipe: GPUComputePipeline, g: GPUBindGroup) => {
        pass.setPipeline(pipe);
        pass.setBindGroup(0, g);
        pass.dispatchWorkgroups(gx, gy);
      };
      run(pipes.curl, curl);
      run(pipes.vorticity, vort);
      run(pipes.divergence, div);
      for (let i = 0; i < Math.min(settings.pressureIterations, 200); i += 2) { run(pipes.jacobi, jacobi[0]); run(pipes.jacobi, jacobi[1]); }
      run(pipes.gradient, grad);
      run(pipes.advectVelocity, advV);
      run(pipes.advectDye, advD);
      pass.end();
      parity = 1 - parity;
      if (!dst) return;
      const dye = pick(parity).dye;
      if (shown?.[0] !== src || shown[1] !== dye) shown = [src, dye, bindGroup(device, showLayout, [src, dye, lin])];
      fullscreenPass(encoder, dst, show, shown[2]);
    },
    destroy() { for (const t of textures) t.destroy(); buffer.destroy(); textures = []; },
  };
}
