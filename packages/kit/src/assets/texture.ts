import { bindGroup, fullscreenPass, fullscreenVS } from "../utils/index.ts";

export type TextureArrayOptions = { srgb?: boolean; mips?: boolean; label?: string };

export const mipCount = (width: number, height: number) => Math.floor(Math.log2(Math.max(width, height, 1))) + 1;

const DOWNSAMPLE = /* wgsl */ `${fullscreenVS}
@group(0) @binding(0) var s: sampler;
@group(0) @binding(1) var t: texture_2d<f32>;
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let size = vec2f(max(textureDimensions(t) / 2u, vec2u(1u)));
  return textureSampleLevel(t, s, p.xy / size, 0.0);
}`;

const cache = new WeakMap<GPUDevice, Map<GPUTextureFormat, { pipeline: GPURenderPipeline; sampler: GPUSampler }>>();

function downsampler(device: GPUDevice, format: GPUTextureFormat) {
  let byFormat = cache.get(device);
  if (!byFormat) cache.set(device, (byFormat = new Map()));
  let entry = byFormat.get(format);
  if (!entry) {
    const module = device.createShaderModule({ label: "mips", code: DOWNSAMPLE });
    entry = {
      pipeline: device.createRenderPipeline({
        label: `mips.${format}`,
        layout: "auto",
        vertex: { module },
        fragment: { module, targets: [{ format }] },
      }),
      sampler: device.createSampler({ minFilter: "linear", magFilter: "linear" }),
    };
    byFormat.set(format, entry);
  }
  return entry;
}

// Render pass, not compute: rgba8unorm-srgb has no STORAGE_BINDING.
export function generateMips(device: GPUDevice, texture: GPUTexture) {
  const { pipeline, sampler } = downsampler(device, texture.format);
  const encoder = device.createCommandEncoder({ label: "mips" });
  const view = (level: number, layer: number) =>
    texture.createView({ dimension: "2d", baseMipLevel: level, mipLevelCount: 1, baseArrayLayer: layer, arrayLayerCount: 1 });
  for (let layer = 0; layer < texture.depthOrArrayLayers; layer++)
    for (let level = 1; level < texture.mipLevelCount; level++)
      fullscreenPass(encoder, view(level, layer), pipeline, bindGroup(device, pipeline.getBindGroupLayout(0), [sampler, view(level - 1, layer)]));
  device.queue.submit([encoder.finish()]);
}

export async function loadTextureArray(device: GPUDevice, sources: ImageBitmapSource[], { srgb = true, mips = true, label = "textures" }: TextureArrayOptions = {}) {
  if (!sources.length) throw new Error(`${label}: empty sources`);
  const bitmaps = await Promise.all(sources.map((s) => createImageBitmap(s, { colorSpaceConversion: "none" })));
  const { width, height } = bitmaps[0];
  if (bitmaps.some((b) => b.width !== width || b.height !== height)) throw new Error(`${label}: all layers must be ${width}x${height}`);
  const texture = device.createTexture({
    label,
    format: srgb ? "rgba8unorm-srgb" : "rgba8unorm",
    size: [width, height, bitmaps.length],
    dimension: "2d",
    mipLevelCount: mips ? mipCount(width, height) : 1,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
  });
  bitmaps.forEach((source, z) => device.queue.copyExternalImageToTexture({ source }, { texture, origin: [0, 0, z] }, [width, height]));
  bitmaps.forEach((b) => b.close());
  if (mips) generateMips(device, texture);
  return texture;
}
