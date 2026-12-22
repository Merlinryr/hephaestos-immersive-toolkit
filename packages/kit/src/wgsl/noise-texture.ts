import { fullscreenPass, fullscreenPipeline, groupLayout } from "../utils/index.ts";
import { hash } from "./index.ts";

// g repeats r shifted by (37, 17), so one fetch reads two z slices of `noiseTex3`.
const BAKE = /* wgsl */ `${hash}
@fragment fn fs(v: VsOut) -> @location(0) vec4f {
  let p = floor(v.pos.xy);
  return vec4f(hash12(p), hash12((p + vec2f(37, 17)) % 256.0), hash22(p + 312.0));
}`;

// Bakes four channels of 256x256 random values. Submit the encoder before destroy().
export function createNoiseTexture(device: GPUDevice, encoder: GPUCommandEncoder) {
  const format = "rgba8unorm";
  const texture = device.createTexture({
    label: "noise", size: [256, 256], format, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
  });
  const view = texture.createView();
  const sampler = device.createSampler({ minFilter: "linear", magFilter: "linear", addressModeU: "repeat", addressModeV: "repeat" });
  fullscreenPass(encoder, view, fullscreenPipeline(device, groupLayout(device, []), BAKE, [{ format }]));
  return { view, sampler, destroy: () => texture.destroy() };
}

// Value noise that repeats every 256 units. tex, tile: view and sampler of createNoiseTexture.
// noiseTex2, noiseTex3: one filtered fetch. noiseTexSmooth: four loads, full precision, for heights that need clean normals.
export const noiseTexture = /* wgsl */ `
fn noiseTex2(tex: texture_2d<f32>, tile: sampler, p: vec2f) -> vec4f {
  let f = fract(p);
  return textureSampleLevel(tex, tile, (floor(p) + f*f*(3.0-2.0*f) + 0.5) / 256.0, 0.0);
}
fn noiseTex3(tex: texture_2d<f32>, tile: sampler, p: vec3f) -> f32 {
  let f = fract(p.z);
  let rg = noiseTex2(tex, tile, p.xy + vec2f(37, 17) * floor(p.z)).rg;
  return mix(rg.x, rg.y, f*f*(3.0 - 2.0*f));
}
fn noiseTexSmooth(tex: texture_2d<f32>, p: vec2f) -> vec4f {
  let i = vec2i(floor(p));
  let f = fract(p);
  let u = f*f*f*(f*(6.0*f - 15.0) + 10.0);
  let mask = vec2i(255);
  let a = textureLoad(tex, i & mask, 0);
  let b = textureLoad(tex, (i + vec2i(1,0)) & mask, 0);
  let c = textureLoad(tex, (i + vec2i(0,1)) & mask, 0);
  let d = textureLoad(tex, (i + vec2i(1,1)) & mask, 0);
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
`;
