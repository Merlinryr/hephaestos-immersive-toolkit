import { bindGroup, fullscreenPass, fullscreenPipeline, groupLayout } from "../utils/index.ts";
import { hash } from "../wgsl/index.ts";
import { multisample } from "./depth.ts";
import type { Pass } from "./types.ts";

export const fogShader = /* wgsl */ `${hash}
override VOLUMETRIC: bool = false;
override SHADOWED: bool = false;
struct FogU {
  invViewProj: mat4x4f, lightVP: mat4x4f,
  camera: vec3f, time: f32,
  sunDir: vec3f, density: f32,
  color: vec3f, falloff: f32,
  sunColor: vec3f, anisotropy: f32,
  baseHeight: f32, maxDistance: f32, _p0: f32, _p1: f32,
}
@group(0) @binding(0) var depth: texture_depth_2d;
@group(0) @binding(1) var shadowMap: texture_depth_2d;
@group(0) @binding(2) var cmp: sampler_comparison;
@group(0) @binding(3) var<uniform> u: FogU;

fn henyeyGreenstein(c: f32, g: f32) -> f32 {
  let g2 = g * g;
  return (1.0 - g2) / (12.5663706 * pow(max(1.0 + g2 - 2.0 * g * c, 1e-4), 1.5));
}
fn sunVisibility(p: vec3f) -> f32 {
  if (!SHADOWED) { return 1.0; }
  let c = u.lightVP * vec4f(p, 1.0);
  let q = c.xyz / select(c.w, 1e-6, abs(c.w) < 1e-6);
  let uv = q.xy * vec2f(0.5, -0.5) + 0.5;
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0)) || q.z > 1.0) { return 1.0; }
  return textureSampleCompareLevel(shadowMap, cmp, uv, q.z);
}
@fragment fn fs(in: VsOut) -> @location(0) vec4f {
  let dims = vec2i(textureDimensions(depth));
  let z = textureLoad(depth, clamp(vec2i(in.uv * vec2f(dims)), vec2i(0), dims - 1), 0);
  let w = u.invViewProj * vec4f(in.uv.x * 2.0 - 1.0, 1.0 - in.uv.y * 2.0, z, 1.0);
  let toP = w.xyz / select(w.w, 1e-6, abs(w.w) < 1e-6) - u.camera;
  let len = max(length(toP), 1e-5);
  let rd = toP / len;
  let dist = min(len, u.maxDistance);
  let phase = henyeyGreenstein(dot(rd, u.sunDir), u.anisotropy);
  if (!VOLUMETRIC) {
    // integral of density * exp(-falloff * (y0 + rd.y * t)) over [0, dist]; k -> 0 limit is dist
    let k = u.falloff * rd.y * dist;
    let span = select(dist * (1.0 - exp(-k)) / k, dist * (1.0 - 0.5 * k), abs(k) < 1e-3);
    let tau = u.density * exp(-u.falloff * (u.camera.y - u.baseHeight)) * span;
    let t = exp(-max(tau, 0.0));
    return vec4f((1.0 - t) * (u.color + u.sunColor * phase), t);
  }
  let seed = floor(fract(u.time * 0.618034) * 4096.0);
  let dt = dist / 16.0;
  var tr = 1.0;
  var acc = vec3f(0.0);
  var t = hash12(in.pos.xy + seed) * dt;
  for (var i = 0; i < 16; i++) {
    let p = u.camera + rd * t;
    let d = u.density * exp(-u.falloff * (p.y - u.baseHeight));
    let a = 1.0 - exp(-d * dt);
    acc += tr * a * (u.color + u.sunColor * phase * sunVisibility(p));
    tr *= 1.0 - a;
    if (tr < 0.01) { break; }
    t += dt;
  }
  return vec4f(acc, tr);
}`;

const COMPOSITE = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var fogTex: texture_2d<f32>;
@group(0) @binding(2) var lin: sampler;
@fragment fn fs(in: VsOut) -> @location(0) vec4f {
  let f = textureSampleLevel(fogTex, lin, in.uv, 0.0);
  return vec4f(textureSampleLevel(src, lin, in.uv, 0.0).rgb * f.a + f.rgb, 1.0);
}`;

type Vec3 = readonly [number, number, number];
export type FogMode = "analytic" | "volumetric";
export interface FogSettings { density: number; falloff: number; baseHeight: number; maxDistance: number; anisotropy: number; color: Vec3; sunColor: Vec3 }
export interface FogShadow { readonly view: GPUTextureView; readonly compareSampler: GPUSampler }
export interface FogOptions extends Partial<FogSettings> { format?: GPUTextureFormat; mode?: FogMode; halfRes?: boolean; multisampled?: boolean; shadow?: FogShadow }
export interface FogParams { depth: GPUTextureView; invViewProj: Float32Array; camera: Vec3; sunDir: Vec3; lightViewProj?: Float32Array; time?: number }
export interface Fog extends Pass<GPUTextureView, GPUTextureView, FogParams> { readonly settings: FogSettings }

export function createFog(device: GPUDevice, { format = "rgba16float", mode = "analytic", halfRes = false, multisampled = false, shadow, ...rest }: FogOptions = {}): Fog {
  const settings: FogSettings = { density: 0.04, falloff: 0.3, baseHeight: 0, maxDistance: 200, anisotropy: 0.6, color: [0.5, 0.6, 0.7], sunColor: [1, 0.9, 0.7], ...rest };
  const layout = groupLayout(device, [multisampled ? "depthMs" : "depth", "depth", "compare", "uniform"]);
  const compLayout = groupLayout(device, ["tex", "tex", "sampler"]);
  const fog = fullscreenPipeline(device, layout, multisample(fogShader, multisampled), [{ format: "rgba16float" }], "fs", { VOLUMETRIC: +(mode === "volumetric"), SHADOWED: +!!shadow });
  const comp = fullscreenPipeline(device, compLayout, COMPOSITE, [{ format }]);
  const lin = device.createSampler({ magFilter: "linear", minFilter: "linear" });
  const data = new Float32Array(52);
  const buffer = device.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const dummy = device.createTexture({ size: [1, 1], format: "depth32float", usage: GPUTextureUsage.TEXTURE_BINDING });
  const dummyView = dummy.createView();
  const cmp = shadow?.compareSampler ?? device.createSampler({ compare: "less" });
  let target: GPUTexture | undefined;
  let view!: GPUTextureView;
  let last: { depth?: GPUTextureView; src?: GPUTextureView; shadow?: GPUTextureView; fog?: GPUBindGroup; comp?: GPUBindGroup } = {};
  return {
    settings,
    resize(w, h) {
      target?.destroy();
      const s = halfRes ? 2 : 1;
      target = device.createTexture({ size: [Math.ceil(w / s), Math.ceil(h / s)], format: "rgba16float", usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
      view = target.createView();
      last = {};
    },
    encode(encoder, src, dst, p) {
      if (!p) throw new Error("fog needs depth and camera params");
      const s = settings;
      data.set(p.invViewProj, 0);
      if (p.lightViewProj) data.set(p.lightViewProj, 16);
      data.set([...p.camera, (p.time ?? 0) % 1000, ...p.sunDir, s.density, ...s.color, s.falloff, ...s.sunColor, s.anisotropy, s.baseHeight, s.maxDistance, 0, 0], 32);
      device.queue.writeBuffer(buffer, 0, data);
      const sv = shadow?.view ?? dummyView;
      if (last.depth !== p.depth || last.shadow !== sv) last = { ...last, depth: p.depth, shadow: sv, fog: bindGroup(device, layout, [p.depth, sv, cmp, buffer]) };
      if (last.src !== src) last = { ...last, src, comp: bindGroup(device, compLayout, [src, view, lin]) };
      fullscreenPass(encoder, view, fog, last.fog);
      fullscreenPass(encoder, dst, comp, last.comp);
    },
    destroy() { target?.destroy(); dummy.destroy(); buffer.destroy(); },
  };
}
