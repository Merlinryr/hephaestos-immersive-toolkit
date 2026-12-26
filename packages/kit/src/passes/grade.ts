import { bindGroup, fullscreenPass, fullscreenPipeline, groupLayout, uniformBlock } from "../utils/index.ts";
import { agx, hash, luminance, pbrNeutral, srgb } from "../wgsl/index.ts";
import type { Pass } from "./types.ts";

export const gradeShader = /* wgsl */ `${hash}${srgb}${luminance}${agx}${pbrNeutral}
override TONEMAP: u32 = 0u;
struct GradeU { exposure: f32, saturation: f32, contrast: f32, vignette: f32, grain: f32, time: f32, dither: f32, _p: f32, shadowTint: vec4f, highlightTint: vec4f }
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var lin: sampler;
@group(0) @binding(2) var<uniform> u: GradeU;

@fragment fn fs(in: VsOut) -> @location(0) vec4f {
  var c = max(textureSampleLevel(src, lin, in.uv, 0.0).rgb, vec3f(0.0)) * u.exposure;
  c = min(select(vec3f(0.0), c, c == c), vec3f(65504.0));
  if (TONEMAP == 0u) { c = agxToneMapLinear(c); } else { c = pbrNeutralToneMap(c); }
  c = max(mix(vec3f(luminance709(c)), c, u.saturation), vec3f(0.0));
  c *= mix(u.shadowTint.rgb, u.highlightTint.rgb, sqrt(saturate(luminance709(c))));
  let d = in.uv - 0.5;
  c *= mix(1.0, smoothstep(0.85, 0.2, length(d * vec2f(1.0, 0.85))), u.vignette);
  let seed = floor(fract(u.time * 0.618034) * 4096.0);
  let g = hash12(in.pos.xy + vec2f(seed, seed * 1.37)) - 0.5;
  c = max(c + g * u.grain * (1.0 - luminance709(saturate(c))), vec3f(0.0));
  let s = saturate((linearToSrgb(saturate(c)) - 0.5) * u.contrast + 0.5);
  return vec4f(s + (dither8(in.pos.xy + 131.0 + seed) + dither8(in.pos.xy + 977.0 - seed)) * u.dither, 1.0);
}`;

export type Tonemap = "agx" | "neutral";
type Vec3 = readonly [number, number, number];
// shadowTint, highlightTint: linear multipliers, [1, 1, 1] is neutral
export interface GradeSettings { exposure: number; saturation: number; contrast: number; vignette: number; grain: number; dither: number; shadowTint: Vec3; highlightTint: Vec3 }
export interface GradeOptions extends Partial<GradeSettings> { format: GPUTextureFormat; tonemap?: Tonemap }
export interface Grade extends Pass<GPUTextureView, GPUTextureView, number> { readonly settings: GradeSettings }

const KEYS = ["exposure", "saturation", "contrast", "vignette", "grain", "dither"] as const;

// params: time in seconds (animates grain)
export function createGrade(device: GPUDevice, { format, tonemap = "agx", ...rest }: GradeOptions): Grade {
  const settings: GradeSettings = { exposure: 1, saturation: 1, contrast: 1, vignette: 0.3, grain: 0.04, dither: 1, shadowTint: [1, 1, 1], highlightTint: [1, 1, 1], ...rest };
  const u = uniformBlock([...KEYS.slice(0, 5), "time", "dither"]);
  const tints = new Float32Array(8);
  const buffer = device.createBuffer({ size: u.data.byteLength + tints.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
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
      tints.set(settings.shadowTint, 0);
      tints.set(settings.highlightTint, 4);
      device.queue.writeBuffer(buffer, 0, u.data);
      device.queue.writeBuffer(buffer, u.data.byteLength, tints);
      if (last?.[0] !== src) last = [src, bindGroup(device, layout, [src, lin, buffer])];
      fullscreenPass(encoder, dst, pipeline, last[1]);
    },
    destroy() { buffer.destroy(); },
  };
}
