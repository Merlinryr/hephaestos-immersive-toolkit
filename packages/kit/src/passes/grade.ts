import { bindGroup, fullscreenPass, fullscreenPipeline, groupLayout, uniformBlock } from "../utils/index.ts";
import { agx, hash, luminance, pbrNeutral, srgb } from "../wgsl/index.ts";
import type { Pass } from "./types.ts";

export const gradeShader = /* wgsl */ `${hash}${srgb}${luminance}${agx}${pbrNeutral}
override TONEMAP: u32 = 0u;
struct GradeU { exposure: f32, saturation: f32, contrast: f32, vignette: f32, grain: f32, time: f32, dither: f32, _p: f32 }
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var lin: sampler;
@group(0) @binding(2) var<uniform> u: GradeU;

@fragment fn fs(in: VsOut) -> @location(0) vec4f {
  var c = max(textureSampleLevel(src, lin, in.uv, 0.0).rgb, vec3f(0.0)) * u.exposure;
  c = min(select(vec3f(0.0), c, c == c), vec3f(65504.0));
  if (TONEMAP == 0u) { c = agxToneMapLinear(c); } else { c = pbrNeutralToneMap(c); }
  c = max(mix(vec3f(luminance709(c)), c, u.saturation), vec3f(0.0));
  let d = in.uv - 0.5;
  c *= mix(1.0, smoothstep(0.85, 0.2, length(d * vec2f(1.0, 0.85))), u.vignette);
  let seed = floor(fract(u.time * 0.618034) * 4096.0);
  let g = hash12(in.pos.xy + vec2f(seed, seed * 1.37)) - 0.5;
  c = max(c + g * u.grain * (1.0 - luminance709(min(c, vec3f(1.0)))), vec3f(0.0));
  var s = clamp((linearToSrgb(min(c, vec3f(1.0))) - 0.5) * u.contrast + 0.5, vec3f(0.0), vec3f(1.0));
  let t = hash12(in.pos.xy + 131.0 + seed) + hash12(in.pos.xy + 977.0 - seed) - 1.0;
  s += t * u.dither / 255.0;
  return vec4f(s, 1.0);
}`;

export type Tonemap = "agx" | "neutral";
export interface GradeSettings { exposure: number; saturation: number; contrast: number; vignette: number; grain: number; dither: number }
export interface GradeOptions extends Partial<GradeSettings> { format: GPUTextureFormat; tonemap?: Tonemap }
export interface Grade extends Pass<GPUTextureView, GPUTextureView, number> { readonly settings: GradeSettings }

const KEYS = ["exposure", "saturation", "contrast", "vignette", "grain", "dither"] as const;

// params: time in seconds (animates grain)
export function createGrade(device: GPUDevice, { format, tonemap = "agx", ...rest }: GradeOptions): Grade {
  const settings: GradeSettings = { exposure: 1, saturation: 1, contrast: 1, vignette: 0.3, grain: 0.04, dither: 1, ...rest };
  const u = uniformBlock([...KEYS.slice(0, 5), "time", "dither"]);
  const buffer = device.createBuffer({ size: u.data.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const layout = groupLayout(device, ["tex", "sampler", "uniform"]);
  const pipeline = fullscreenPipeline(device, layout, gradeShader, [{ format }], "fs", { TONEMAP: tonemap === "agx" ? 0 : 1 });
  const lin = device.createSampler({ magFilter: "linear", minFilter: "linear" });
  let last: [GPUTextureView, GPUBindGroup] | undefined;
  return {
    settings,
    resize() {},
    encode(encoder, src, dst, time = 0) {
      for (const k of KEYS) u.set(k, settings[k]);
      u.set("time", time % 1000);
      device.queue.writeBuffer(buffer, 0, u.data);
      if (last?.[0] !== src) last = [src, bindGroup(device, layout, [src, lin, buffer])];
      fullscreenPass(encoder, dst, pipeline, last[1]);
    },
    destroy() { buffer.destroy(); },
  };
}
