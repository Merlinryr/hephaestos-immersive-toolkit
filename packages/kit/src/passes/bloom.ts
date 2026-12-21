import { additive, bindGroup, fullscreenPass, fullscreenPipeline, groupLayout, uniformBlock } from "../utils/index.ts";
import { luminance } from "../wgsl/index.ts";
import { mipLevels, mipSize } from "./mipchain.ts";
import type { Pass } from "./types.ts";

export const bloomShader = /* wgsl */ `${luminance}
struct BloomU { threshold: f32, knee: f32, intensity: f32, radius: f32 }
@group(0) @binding(0) var a: texture_2d<f32>;
@group(0) @binding(1) var b: texture_2d<f32>;
@group(0) @binding(2) var lin: sampler;
@group(0) @binding(3) var<uniform> u: BloomU;

fn tap(t: texture_2d<f32>, uv: vec2f) -> vec3f {
  let c = textureSampleLevel(t, lin, uv, 0.0).rgb;
  return min(select(vec3f(0.0), c, c == c), vec3f(65504.0));
}
fn karisWeight(c: vec3f) -> f32 { return 1.0 / (1.0 + luminance709(c)); }
// Jimenez 13-tap: one inner box (0.5) + four overlapping outer boxes (0.125), optionally Karis-averaged per box
fn down13(uv: vec2f, karis: bool) -> vec3f {
  let t = 1.0 / vec2f(textureDimensions(a));
  let A = tap(a, uv + t * vec2f(-2.0, -2.0)); let B = tap(a, uv + t * vec2f(0.0, -2.0)); let C = tap(a, uv + t * vec2f(2.0, -2.0));
  let D = tap(a, uv + t * vec2f(-2.0, 0.0)); let E = tap(a, uv); let F = tap(a, uv + t * vec2f(2.0, 0.0));
  let G = tap(a, uv + t * vec2f(-2.0, 2.0)); let H = tap(a, uv + t * vec2f(0.0, 2.0)); let I = tap(a, uv + t * vec2f(2.0, 2.0));
  let J = tap(a, uv + t * vec2f(-1.0, -1.0)); let K = tap(a, uv + t * vec2f(1.0, -1.0));
  let L = tap(a, uv + t * vec2f(-1.0, 1.0)); let M = tap(a, uv + t * vec2f(1.0, 1.0));
  let g0 = (J + K + L + M) * 0.25; let g1 = (A + B + D + E) * 0.25; let g2 = (B + C + E + F) * 0.25;
  let g3 = (D + E + G + H) * 0.25; let g4 = (E + F + H + I) * 0.25;
  if (!karis) { return g0 * 0.5 + (g1 + g2 + g3 + g4) * 0.125; }
  let w0 = karisWeight(g0) * 0.5; let w1 = karisWeight(g1) * 0.125; let w2 = karisWeight(g2) * 0.125;
  let w3 = karisWeight(g3) * 0.125; let w4 = karisWeight(g4) * 0.125;
  return (g0 * w0 + g1 * w1 + g2 * w2 + g3 * w3 + g4 * w4) / max(w0 + w1 + w2 + w3 + w4, 1e-5);
}
fn tent(t: texture_2d<f32>, uv: vec2f) -> vec3f {
  let d = u.radius / vec2f(textureDimensions(t));
  var s = tap(t, uv) * 4.0;
  s += (tap(t, uv + vec2f(-d.x, 0.0)) + tap(t, uv + vec2f(d.x, 0.0)) + tap(t, uv + vec2f(0.0, -d.y)) + tap(t, uv + vec2f(0.0, d.y))) * 2.0;
  s += tap(t, uv - d) + tap(t, uv + d) + tap(t, uv + vec2f(d.x, -d.y)) + tap(t, uv + vec2f(-d.x, d.y));
  return s / 16.0;
}
@fragment fn prefilter(in: VsOut) -> @location(0) vec4f {
  let c = down13(in.uv, true);
  let br = max(c.r, max(c.g, c.b));
  var soft = clamp(br - u.threshold + u.knee, 0.0, 2.0 * u.knee);
  soft = soft * soft / (4.0 * u.knee + 1e-5);
  return vec4f(c * max(soft, br - u.threshold) / max(br, 1e-5), 1.0);
}
@fragment fn down(in: VsOut) -> @location(0) vec4f { return vec4f(down13(in.uv, false), 1.0); }
@fragment fn up(in: VsOut) -> @location(0) vec4f { return vec4f(tent(a, in.uv), 0.0); }
@fragment fn composite(in: VsOut) -> @location(0) vec4f {
  return vec4f(tap(a, in.uv) + tent(b, in.uv) * u.intensity, 1.0);
}`;

export interface BloomSettings { threshold: number; knee: number; intensity: number; radius: number }
export interface BloomOptions extends Partial<BloomSettings> { format?: GPUTextureFormat; levels?: number; composite?: boolean }
export interface Bloom extends Pass {
  readonly settings: BloomSettings;
  readonly view: GPUTextureView | undefined;
}

export const bloomSizes = (w: number, h: number, levels = 5) => {
  const [bw, bh] = [Math.max(1, Math.ceil(w / 2)), Math.max(1, Math.ceil(h / 2))];
  return Array.from({ length: mipLevels(bw, bh, levels) }, (_, i) => mipSize(bw, bh, i));
};

export function createBloom(device: GPUDevice, { format = "rgba16float", levels = 5, composite = true, ...rest }: BloomOptions = {}): Bloom {
  const settings: BloomSettings = { threshold: 1, knee: 0.5, intensity: 0.15, radius: 1, ...rest };
  const u = uniformBlock(["threshold", "knee", "intensity", "radius"]);
  const buffer = device.createBuffer({ size: u.data.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const layout = groupLayout(device, ["tex", "tex", "sampler", "uniform"]);
  const hdr = "rgba16float";
  const pre = fullscreenPipeline(device, layout, bloomShader, [{ format: hdr }], "prefilter");
  const down = fullscreenPipeline(device, layout, bloomShader, [{ format: hdr }], "down");
  const up = fullscreenPipeline(device, layout, bloomShader, [{ format: hdr, blend: additive }], "up");
  const comp = fullscreenPipeline(device, layout, bloomShader, [{ format }], "composite");
  const lin = device.createSampler({ magFilter: "linear", minFilter: "linear" });
  let texture: GPUTexture | undefined;
  let views: GPUTextureView[] = [];
  let groups: GPUBindGroup[] = [];
  let last: [GPUTextureView, GPUBindGroup, GPUBindGroup] | undefined;
  const pair = (a: GPUTextureView, b = a) => bindGroup(device, layout, [a, b, lin, buffer]);
  return {
    settings,
    get view() { return views[0]; },
    resize(w, h) {
      texture?.destroy();
      const sizes = bloomSizes(w, h, levels);
      texture = device.createTexture({ size: sizes[0], format: hdr, mipLevelCount: sizes.length, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
      views = sizes.map((_, baseMipLevel) => texture!.createView({ baseMipLevel, mipLevelCount: 1 }));
      groups = views.map((v) => pair(v));
      last = undefined;
    },
    encode(encoder, src, dst) {
      for (const k of ["threshold", "knee", "intensity", "radius"] as const) u.set(k, settings[k]);
      device.queue.writeBuffer(buffer, 0, u.data);
      if (last?.[0] !== src) last = [src, pair(src), pair(src, views[0])];
      fullscreenPass(encoder, views[0], pre, last[1]);
      for (let i = 1; i < views.length; i++) fullscreenPass(encoder, views[i], down, groups[i - 1]);
      for (let i = views.length - 1; i > 0; i--) {
        const pass = encoder.beginRenderPass({ colorAttachments: [{ view: views[i - 1], loadOp: "load", storeOp: "store" }] });
        pass.setPipeline(up);
        pass.setBindGroup(0, groups[i]);
        pass.draw(3);
        pass.end();
      }
      if (composite) fullscreenPass(encoder, dst, comp, last[2]);
    },
    destroy() { texture?.destroy(); buffer.destroy(); texture = undefined; },
  };
}
