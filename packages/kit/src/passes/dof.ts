import { bindGroup, fullscreenPass, fullscreenPipeline, groupLayout } from "../utils/index.ts";
import { depthView, multisample, setView, VIEW_FLOATS, type DepthParams } from "./depth.ts";
import type { Pass } from "./types.ts";

const UNIFORM = /* wgsl */ `
struct DofU { view: View, focus: f32, range: f32, aperture: f32, maxBlur: f32 }`;

// Alpha: signed blur size, -1 (full, in front) to 1 (full, behind)
export const cocShader = /* wgsl */ `${depthView}${UNIFORM}
@group(0) @binding(0) var depth: texture_depth_2d;
@group(0) @binding(1) var<uniform> u: DofU;
@group(0) @binding(2) var src: texture_2d<f32>;
@group(0) @binding(3) var lin: sampler;
@fragment fn fs(in: VsOut) -> @location(0) vec4f {
  let size = vec2i(textureDimensions(depth));
  let px = min(vec2i(in.uv * vec2f(size)), size - 1);
  let d = viewDepth(u.view, worldAt(u.view, in.uv, textureLoad(depth, px, 0)));
  let off = d - u.focus;
  let coc = sign(off) * max(abs(off) - u.range, 0.0) / d * u.aperture;
  return vec4f(textureSampleLevel(src, lin, in.uv, 0.0).rgb, clamp(coc, -1.0, 1.0));
}`;

// Golden-angle gather after D. Gustafsson, "Bokeh depth of field in a single pass"
export const dofShader = /* wgsl */ `${depthView}${UNIFORM}
@group(0) @binding(0) var sharp: texture_2d<f32>;
@group(0) @binding(1) var blurred: texture_2d<f32>;
@group(0) @binding(2) var lin: sampler;
@group(0) @binding(3) var<uniform> u: DofU;
const TAPS = 60u;

@fragment fn gather(in: VsOut) -> @location(0) vec4f {
  let size = vec2f(textureDimensions(sharp));
  let reach = u.maxBlur * vec2f(size.y / size.x, 1.0);
  let center = textureSampleLevel(sharp, lin, in.uv, 0.0);
  let own = abs(center.a);
  // Eight probes first: a sharp area skips the gather
  var near = own;
  for (var i = 0u; i < 8u; i++) {
    let a = f32(i) * 0.7853982;
    near = max(near, abs(textureSampleLevel(sharp, lin, in.uv + vec2f(cos(a), sin(a)) * select(0.5, 1.0, (i & 1u) == 0u) * reach, 0.0).a));
  }
  if (near < 0.05) { return vec4f(center.rgb, 0.0); }
  let spin = pixelNoise(in.pos.xy) * 6.2831853;
  var color = center.rgb;
  var total = 1.0;
  var front = 0.0;
  for (var i = 1u; i < TAPS; i++) {
    let r = sqrt(f32(i) / f32(TAPS));
    let a = f32(i) * 2.39996323 + spin;
    let s = textureSampleLevel(sharp, lin, in.uv + vec2f(cos(a), sin(a)) * r * reach, 0.0);
    // A sample behind the center may not spread over sharper pixels
    let spread = select(abs(s.a), min(abs(s.a), own * 2.0), s.a > center.a);
    let m = smoothstep(r - 0.12, r + 0.12, spread);
    color += mix(color / total, min(s.rgb, vec3f(24.0)), m);
    total += 1.0;
    front += m * step(s.a, -0.05);
  }
  return vec4f(color / total, max(smoothstep(0.06, 0.28, own), saturate(front / f32(TAPS) * 2.5)));
}

@fragment fn combine(in: VsOut) -> @location(0) vec4f {
  // Four bilinear taps hide the last gather noise
  let t = 0.75 / vec2f(textureDimensions(blurred));
  let b = 0.25 * (textureSampleLevel(blurred, lin, in.uv + t, 0.0) + textureSampleLevel(blurred, lin, in.uv - t, 0.0)
    + textureSampleLevel(blurred, lin, in.uv + vec2f(t.x, -t.y), 0.0) + textureSampleLevel(blurred, lin, in.uv - vec2f(t.x, -t.y), 0.0));
  return vec4f(mix(textureSampleLevel(sharp, lin, in.uv, 0.0).rgb, b.rgb, b.a), 1.0);
}`;

// focus, range: view depth and the sharp distance around it, in world units
// aperture: blur per relative depth offset. maxBlur: largest radius, as a part of the frame height
export interface DofSettings { focus: number; range: number; aperture: number; maxBlur: number }
export interface DofOptions extends Partial<DofSettings> { format?: GPUTextureFormat; multisampled?: boolean }
export interface Dof extends Pass<GPUTextureView, GPUTextureView, DepthParams> { readonly settings: DofSettings }

export function createDof(device: GPUDevice, { format = "rgba16float", multisampled = false, ...rest }: DofOptions = {}): Dof {
  const settings: DofSettings = { focus: 5, range: 0, aperture: 1, maxBlur: 0.012, ...rest };
  const hdr = "rgba16float";
  const cocLayout = groupLayout(device, [multisampled ? "depthMs" : "depth", "uniform", "tex", "sampler"]);
  const layout = groupLayout(device, ["tex", "tex", "sampler", "uniform"]);
  const coc = fullscreenPipeline(device, cocLayout, multisample(cocShader, multisampled), [{ format: hdr }]);
  const gather = fullscreenPipeline(device, layout, dofShader, [{ format: hdr }], "gather");
  const combine = fullscreenPipeline(device, layout, dofShader, [{ format }], "combine");
  const lin = device.createSampler({ magFilter: "linear", minFilter: "linear" });
  const data = new Float32Array(VIEW_FLOATS + 4);
  const buffer = device.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  let textures: GPUTexture[] = [];
  let views: GPUTextureView[] = [];
  let groups: GPUBindGroup[] = [];
  let last: { depth?: GPUTextureView; src?: GPUTextureView; group?: GPUBindGroup } = {};
  return {
    settings,
    resize(w, h) {
      for (const t of textures) t.destroy();
      // A blur has no fine detail, so it stops growing at 1440p
      const low = Math.min(0.5, 720 / h);
      textures = [1, low].map((s) => device.createTexture({ size: [Math.ceil(w * s), Math.ceil(h * s)], format: hdr, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING }));
      views = textures.map((t) => t.createView());
      groups = [bindGroup(device, layout, [views[0], views[0], lin, buffer]), bindGroup(device, layout, [views[0], views[1], lin, buffer])];
      last = {};
    },
    encode(encoder, src, dst, p) {
      if (!p) throw new Error("dof needs depth and camera params");
      setView(data, p);
      data.set([settings.focus, settings.range, settings.aperture, settings.maxBlur], VIEW_FLOATS);
      device.queue.writeBuffer(buffer, 0, data);
      if (last.depth !== p.depth || last.src !== src) last = { depth: p.depth, src, group: bindGroup(device, cocLayout, [p.depth, buffer, src, lin]) };
      fullscreenPass(encoder, views[0], coc, last.group);
      fullscreenPass(encoder, views[1], gather, groups[0]);
      fullscreenPass(encoder, dst, combine, groups[1]);
    },
    destroy() { for (const t of textures) t.destroy(); buffer.destroy(); },
  };
}
