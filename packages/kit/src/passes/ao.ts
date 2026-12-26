import { bindGroup, fullscreenPass, fullscreenPipeline, groupLayout } from "../utils/index.ts";
import { depthView, multisample, setView, VIEW_FLOATS, type DepthParams } from "./depth.ts";
import type { Pass } from "./types.ts";

const UNIFORM = /* wgsl */ `
struct AoU { view: View, tint: vec3f, radius: f32, intensity: f32 }`;

export const aoShader = /* wgsl */ `${depthView}${UNIFORM}
@group(0) @binding(0) var depth: texture_depth_2d;
@group(0) @binding(1) var<uniform> u: AoU;
const TAPS = 14u;

fn position(px: vec2i, size: vec2i) -> vec3f {
  let q = clamp(px, vec2i(0), size - 1);
  return worldAt(u.view, (vec2f(q) + 0.5) / vec2f(size), textureLoad(depth, q, 0));
}
// r: openness 0..1, g: view depth
@fragment fn fs(in: VsOut) -> @location(0) vec4f {
  let size = vec2i(textureDimensions(depth));
  let px = vec2i(in.uv * vec2f(size));
  let p = position(px, size);
  let d = viewDepth(u.view, p);
  // The smaller of the two differences does not cross an edge
  let e = p - position(px - vec2i(1, 0), size); let w = position(px + vec2i(1, 0), size) - p;
  let s = p - position(px - vec2i(0, 1), size); let t = position(px + vec2i(0, 1), size) - p;
  var n = cross(select(t, s, dot(s, s) < dot(t, t)), select(w, e, dot(e, e) < dot(w, w)));
  n = n / max(length(n), 1e-20);

  let z = textureLoad(depth, px, 0);
  let texel = length(worldAt(u.view, in.uv + vec2f(0.0, 1.0 / f32(size.y)), z) - worldAt(u.view, in.uv, z));
  let reach = min(u.radius / max(texel, 1e-9), f32(size.y) * 0.25);
  let r2 = u.radius * u.radius;
  let spin = pixelNoise(in.pos.xy) * 6.2831853;
  var sum = 0.0;
  for (var i = 0u; i < TAPS; i++) {
    let a = f32(i) * 2.39996323 + spin;
    let v = position(px + vec2i(vec2f(cos(a), sin(a)) * (f32(i) + 0.5) / f32(TAPS) * reach), size) - p;
    let vv = dot(v, v);
    sum += max(dot(v, n) - 0.02 * u.radius - 0.0008 * d, 0.0) * sqrt(vv + 0.026 * r2) / (vv + 0.031 * r2) * smoothstep(r2, 0.0, vv);
  }
  return vec4f(max(1.0 - 3.4 * u.intensity * sum / f32(TAPS), 0.0), d, 0.0, 1.0);
}`;

// 4x4 box: removes the interleaved noise, stops at depth edges
export const aoSoftenShader = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@fragment fn fs(in: VsOut) -> @location(0) vec4f {
  let last = vec2i(textureDimensions(src)) - 1;
  let px = vec2i(in.pos.xy);
  let d = textureLoad(src, px, 0).g;
  var sum = vec2f(0.0);
  for (var y = -2; y < 2; y++) { for (var x = -2; x < 2; x++) {
    let s = textureLoad(src, clamp(px + vec2i(x, y), vec2i(0), last), 0);
    sum += vec2f(s.r, 1.0) * (1e-3 + saturate(1.0 - abs(s.g - d) / d * 60.0));
  } }
  return vec4f(sum.x / sum.y, d, 0.0, 1.0);
}`;

const COMPOSITE = /* wgsl */ `${depthView}${UNIFORM}
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var ao: texture_2d<f32>;
@group(0) @binding(2) var lin: sampler;
@group(0) @binding(3) var<uniform> u: AoU;
@fragment fn fs(in: VsOut) -> @location(0) vec4f {
  let c = textureSampleLevel(src, lin, in.uv, 0.0);
  return vec4f(c.rgb * mix(u.tint, vec3f(1.0), textureSampleLevel(ao, lin, in.uv, 0.0).r), c.a);
}`;

type Vec3 = readonly [number, number, number];
// radius: world units. tint: the part of the color that full occlusion keeps, linear
export interface AoSettings { radius: number; intensity: number; tint: Vec3 }
export interface AoOptions extends Partial<AoSettings> { format?: GPUTextureFormat; scale?: number; multisampled?: boolean; composite?: boolean }
export interface Ao extends Pass<GPUTextureView, GPUTextureView, DepthParams> {
  readonly settings: AoSettings;
  readonly view: GPUTextureView | undefined;
}

export function createAo(device: GPUDevice, { format = "rgba16float", scale = 0.5, multisampled = false, composite = true, ...rest }: AoOptions = {}): Ao {
  const settings: AoSettings = { radius: 0.5, intensity: 1, tint: [0, 0, 0], ...rest };
  const target = "rg16float";
  const layout = groupLayout(device, [multisampled ? "depthMs" : "depth", "uniform"]);
  const softLayout = groupLayout(device, ["tex"]);
  const compLayout = groupLayout(device, ["tex", "tex", "sampler", "uniform"]);
  const occlude = fullscreenPipeline(device, layout, multisample(aoShader, multisampled), [{ format: target }]);
  const soften = fullscreenPipeline(device, softLayout, aoSoftenShader, [{ format: target }]);
  const comp = fullscreenPipeline(device, compLayout, COMPOSITE, [{ format }]);
  const lin = device.createSampler({ magFilter: "linear", minFilter: "linear" });
  const data = new Float32Array(VIEW_FLOATS + 8);
  const buffer = device.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  let textures: GPUTexture[] = [];
  let views: GPUTextureView[] = [];
  let soft: GPUBindGroup;
  let last: { depth?: GPUTextureView; src?: GPUTextureView; ao?: GPUBindGroup; comp?: GPUBindGroup } = {};
  return {
    settings,
    get view() { return views[1]; },
    resize(w, h) {
      for (const t of textures) t.destroy();
      const size = [Math.ceil(w * scale), Math.ceil(h * scale)];
      textures = [0, 1].map(() => device.createTexture({ size, format: target, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING }));
      views = textures.map((t) => t.createView());
      soft = bindGroup(device, softLayout, [views[0]]);
      last = {};
    },
    encode(encoder, src, dst, p) {
      if (!p) throw new Error("ao needs depth and camera params");
      setView(data, p);
      data.set([...settings.tint, settings.radius, settings.intensity], VIEW_FLOATS);
      device.queue.writeBuffer(buffer, 0, data);
      if (last.depth !== p.depth) last = { ...last, depth: p.depth, ao: bindGroup(device, layout, [p.depth, buffer]) };
      fullscreenPass(encoder, views[0], occlude, last.ao);
      fullscreenPass(encoder, views[1], soften, soft);
      if (!composite) return;
      if (last.src !== src) last = { ...last, src, comp: bindGroup(device, compLayout, [src, views[1], lin, buffer]) };
      fullscreenPass(encoder, dst, comp, last.comp);
    },
    destroy() { for (const t of textures) t.destroy(); buffer.destroy(); },
  };
}
