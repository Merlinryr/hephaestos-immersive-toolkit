import type { Pass } from "../passes/types.ts";
import { bindGroup, fullscreenPass, fullscreenPipeline, groupLayout } from "../utils/index.ts";

// Anisotropic Kuwahara filter with polynomial weights (Kyprianidis et al. 2010): brush strokes that follow the shapes.
export const brushShader = /* wgsl */ `
struct BrushU { radius: f32, stretch: f32, sharpness: f32, amount: f32 }
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var tensor: texture_2d<f32>;
@group(0) @binding(2) var lin: sampler;
@group(0) @binding(3) var<uniform> u: BrushU;

// Compress HDR to 0..1, so one bright pixel does not win every stroke
fn tap(uv: vec2f) -> vec3f {
  let c = max(textureSampleLevel(src, lin, uv, 0.0).rgb, vec3f(0.0));
  return sqrt(c / (1.0 + max(c.r, max(c.g, c.b))));
}
fn expand(s: vec3f) -> vec3f {
  let c = s * s;
  return c / max(1.0 - max(c.r, max(c.g, c.b)), 1e-3);
}
@fragment fn edges(in: VsOut) -> @location(0) vec4f {
  let t = fwidth(in.uv);
  let a = tap(in.uv - t); let b = tap(in.uv + vec2f(0.0, -t.y)); let c = tap(in.uv + vec2f(t.x, -t.y));
  let d = tap(in.uv + vec2f(-t.x, 0.0)); let e = tap(in.uv + vec2f(t.x, 0.0));
  let f = tap(in.uv + vec2f(-t.x, t.y)); let g = tap(in.uv + vec2f(0.0, t.y)); let h = tap(in.uv + t);
  let x = (c + 2.0 * e + h - a - 2.0 * d - f) * 0.25;
  let y = (f + 2.0 * g + h - a - 2.0 * b - c) * 0.25;
  return vec4f(dot(x, x), dot(y, y), dot(x, y), 1.0);
}
@fragment fn soften(in: VsOut) -> @location(0) vec4f {
  let last = vec2i(textureDimensions(tensor)) - 1;
  var sum = vec4f(0.0);
  for (var y = -3; y <= 3; y++) { for (var x = -3; x <= 3; x++) {
    sum += vec4f(textureLoad(tensor, clamp(vec2i(in.pos.xy) + vec2i(x, y), vec2i(0), last), 0).rgb, 1.0) * exp(-f32(x * x + y * y) / 8.0);
  } }
  return sum / sum.a;
}
const RINGS = 5;
@fragment fn fs(in: VsOut) -> @location(0) vec4f {
  let g = textureSampleLevel(tensor, lin, in.uv, 0.0).rgb;
  let root = sqrt(max((g.x - g.y) * (g.x - g.y) + 4.0 * g.z * g.z, 0.0));
  var along = vec2f(0.5 * (g.y - g.x + root), -g.z);
  let l = length(along);
  along = select(vec2f(0.0, 1.0), along / max(l, 1e-12), l > 1e-7);
  let k = 1.0 + u.stretch * root / max(g.x + g.y, 1e-6);
  // Same look and same cost at every resolution: the taps spread, their number does not change
  let size = vec2f(textureDimensions(src));
  let r = u.radius / 1080.0 * vec2f(size.y / size.x, 1.0);

  var m: array<vec4f, 8>;
  var s: array<vec3f, 8>;
  for (var y = -RINGS; y <= RINGS; y++) { for (var x = -RINGS; x <= RINGS; x++) {
    let v = vec2f(f32(x), f32(y)) / f32(RINGS);
    let vv = dot(v, v);
    if (vv > 1.0) { continue; }
    let c = tap(in.uv + (along * v.x * k + vec2f(-along.y, along.x) * v.y / k) * r);
    // Eight overlapping sectors: four on the axes, four on the diagonals
    let q = vec2f(v.x - v.y, v.x + v.y) * 0.70710678;
    let a = max(vec4f(v.y, -v.x, -v.y, v.x) + 0.333 - 0.839 * vec4f(v.x * v.x, v.y * v.y, v.x * v.x, v.y * v.y), vec4f(0.0));
    let b = max(vec4f(q.y, -q.x, -q.y, q.x) + 0.333 - 0.839 * vec4f(q.x * q.x, q.y * q.y, q.x * q.x, q.y * q.y), vec4f(0.0));
    let wa = a * a; let wb = b * b;
    let norm = exp(-3.125 * vv) / max(dot(wa + wb, vec4f(1.0)), 1e-6);
    for (var i = 0u; i < 4u; i++) {
      m[i * 2u] += vec4f(c, 1.0) * wa[i] * norm; s[i * 2u] += c * c * wa[i] * norm;
      m[i * 2u + 1u] += vec4f(c, 1.0) * wb[i] * norm; s[i * 2u + 1u] += c * c * wb[i] * norm;
    }
  } }
  // The sectors with the least contrast win
  var sum = vec4f(0.0);
  for (var i = 0u; i < 8u; i++) {
    let mean = m[i].rgb / max(m[i].a, 1e-6);
    let spread = abs(s[i] / max(m[i].a, 1e-6) - mean * mean);
    sum += vec4f(mean, 1.0) / (1.0 + pow(255.0 * (spread.r + spread.g + spread.b), 0.5 * u.sharpness));
  }
  let own = textureSampleLevel(src, lin, in.uv, 0.0);
  return vec4f(mix(own.rgb, expand(sum.rgb / sum.a), u.amount), own.a);
}`;

// radius: stroke size in pixels at 1080p. stretch: 0 round, 1 long strokes. sharpness: edge between strokes. amount: 0..1
export interface BrushSettings { radius: number; stretch: number; sharpness: number; amount: number }
export interface BrushOptions extends Partial<BrushSettings> { format?: GPUTextureFormat }
export interface Brush extends Pass { readonly settings: BrushSettings }

export function createBrush(device: GPUDevice, { format = "rgba16float", ...rest }: BrushOptions = {}): Brush {
  const settings: BrushSettings = { radius: 6, stretch: 0.8, sharpness: 8, amount: 1, ...rest };
  const hdr = "rgba16float";
  const layout = groupLayout(device, ["tex", "tex", "sampler", "uniform"]);
  const edges = fullscreenPipeline(device, layout, brushShader, [{ format: hdr }], "edges");
  const soften = fullscreenPipeline(device, layout, brushShader, [{ format: hdr }], "soften");
  const stroke = fullscreenPipeline(device, layout, brushShader, [{ format }]);
  const lin = device.createSampler({ magFilter: "linear", minFilter: "linear" });
  const data = new Float32Array(4);
  const buffer = device.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  let textures: GPUTexture[] = [];
  let views: GPUTextureView[] = [];
  let last: { src?: GPUTextureView; groups: GPUBindGroup[] } = { groups: [] };
  return {
    settings,
    resize(w, h) {
      for (const t of textures) t.destroy();
      const scale = Math.min(1, 1080 / h);
      textures = [0, 1].map(() => device.createTexture({ size: [Math.ceil(w * scale), Math.ceil(h * scale)], format: hdr, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING }));
      views = textures.map((t) => t.createView());
      last = { groups: [] };
    },
    encode(encoder, src, dst) {
      data.set([settings.radius, settings.stretch, settings.sharpness, settings.amount]);
      device.queue.writeBuffer(buffer, 0, data);
      if (last.src !== src) last = { src, groups: [src, views[0], views[1]].map((t) => bindGroup(device, layout, [src, t, lin, buffer])) };
      fullscreenPass(encoder, views[0], edges, last.groups[0]);
      fullscreenPass(encoder, views[1], soften, last.groups[1]);
      fullscreenPass(encoder, dst, stroke, last.groups[2]);
    },
    destroy() { for (const t of textures) t.destroy(); buffer.destroy(); },
  };
}
