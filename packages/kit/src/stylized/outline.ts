import { depthView, multisample, setView, VIEW_FLOATS, type DepthParams } from "../passes/depth.ts";
import type { Pass } from "../passes/types.ts";
import { bindGroup, fullscreenPass, fullscreenPipeline, groupLayout } from "../utils/index.ts";

// 1 / depth is linear across a flat face in a perspective view: its second difference is 0 there and marks only edges.
// The alpha of src scales the lines: write 0 from grass or hair, which would turn into solid ink.
// shortcut: perspective cameras only, use depth in place of 1 / depth for an orthographic one
export const outlineShader = /* wgsl */ `${depthView}
struct OutlineU { view: View, color: vec4f, width: f32, silhouette: f32, crease: f32, distance: f32 }
@group(0) @binding(0) var depth: texture_depth_2d;
@group(0) @binding(1) var<uniform> u: OutlineU;
@group(0) @binding(2) var src: texture_2d<f32>;
@group(0) @binding(3) var lin: sampler;

fn inverseDepth(px: vec2i, size: vec2i) -> f32 {
  let q = clamp(px, vec2i(0), size - 1);
  return 1.0 / viewDepth(u.view, worldAt(u.view, (vec2f(q) + 0.5) / vec2f(size), textureLoad(depth, q, 0)));
}
@fragment fn fs(in: VsOut) -> @location(0) vec4f {
  let size = vec2i(textureDimensions(depth));
  let px = min(vec2i(in.uv * vec2f(size)), size - 1);
  let c = inverseDepth(px, size);
  let reach = max(1, i32(round(u.width * f32(size.y) / 1080.0)));
  // The angle of the sampled span: the thresholds then do not depend on field of view or resolution
  let z = textureLoad(depth, px, 0);
  let span = length(worldAt(u.view, in.uv + vec2f(0.0, f32(reach) / f32(size.y)), z) - worldAt(u.view, in.uv, z)) * c;
  var bend = 0.0;
  var top = c;
  for (var i = 0; i < 4; i++) {
    let o = array(vec2i(1, 0), vec2i(0, 1), vec2i(1, 1), vec2i(1, -1))[i] * reach;
    let a = inverseDepth(px + o, size);
    let b = inverseDepth(px - o, size);
    bend = max(bend, abs(a + b - 2.0 * c));
    top = max(top, max(a, b));
  }
  let k = bend / (top * span);
  let fade = 1.0 - smoothstep(0.5, 1.0, 1.0 / (top * u.distance));
  let ink = max(u.silhouette * smoothstep(6.0, 14.0, k), u.crease * smoothstep(0.9, 1.6, k)) * fade * u.color.a;
  let color = textureSampleLevel(src, lin, in.uv, 0.0);
  return vec4f(mix(color.rgb, u.color.rgb, saturate(ink * color.a)), 1.0);
}`;

type Vec4 = readonly [number, number, number, number];
// color: linear, with opacity. width: pixels at 1080p. silhouette, crease: strength 0..1. distance: view depth where lines end
export interface OutlineSettings { color: Vec4; width: number; silhouette: number; crease: number; distance: number }
export interface OutlineOptions extends Partial<OutlineSettings> { format?: GPUTextureFormat; multisampled?: boolean }
export interface Outline extends Pass<GPUTextureView, GPUTextureView, DepthParams> { readonly settings: OutlineSettings }

export function createOutline(device: GPUDevice, { format = "rgba16float", multisampled = false, ...rest }: OutlineOptions = {}): Outline {
  const settings: OutlineSettings = { color: [0.01, 0.01, 0.015, 1], width: 1.5, silhouette: 1, crease: 0.7, distance: 100, ...rest };
  const layout = groupLayout(device, [multisampled ? "depthMs" : "depth", "uniform", "tex", "sampler"]);
  const pipeline = fullscreenPipeline(device, layout, multisample(outlineShader, multisampled), [{ format }]);
  const lin = device.createSampler({ magFilter: "linear", minFilter: "linear" });
  const data = new Float32Array(VIEW_FLOATS + 8);
  const buffer = device.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  let last: { depth?: GPUTextureView; src?: GPUTextureView; group?: GPUBindGroup } = {};
  return {
    settings,
    resize() {},
    encode(encoder, src, dst, p) {
      if (!p) throw new Error("outline needs depth and camera params");
      const s = settings;
      setView(data, p);
      data.set([...s.color, s.width, s.silhouette, s.crease, s.distance], VIEW_FLOATS);
      device.queue.writeBuffer(buffer, 0, data);
      if (last.depth !== p.depth || last.src !== src) last = { depth: p.depth, src, group: bindGroup(device, layout, [p.depth, buffer, src, lin]) };
      fullscreenPass(encoder, dst, pipeline, last.group);
    },
    destroy() { buffer.destroy(); },
  };
}
