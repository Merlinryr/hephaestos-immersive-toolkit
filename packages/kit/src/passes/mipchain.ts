import { bindGroup, fullscreenPass, fullscreenPipeline, groupLayout } from "../utils/index.ts";
import type { Pass } from "./types.ts";

export const mipLevels = (w: number, h: number, max = Infinity) => Math.max(1, Math.min(max, Math.floor(Math.log2(Math.max(w, h, 1))) + 1));
export const mipSize = (w: number, h: number, level: number) => [Math.max(1, w >> level), Math.max(1, h >> level)] as const;

const FS = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var lin: sampler;
@fragment fn fs(in: VsOut) -> @location(0) vec4f { return textureSampleLevel(src, lin, in.uv, 0.0); }`;

export interface MipChainOptions { format?: GPUTextureFormat; maxLevels?: number; dstFormat?: GPUTextureFormat }

export interface MipChain extends Pass<GPUTextureView, GPUTextureView | undefined, number> {
  readonly levels: number;
  readonly texture: GPUTexture | undefined;
  view(level: number): GPUTextureView;
}

// one bilinear tap at the destination texel centre averages the 2x2 source footprint (linear space)
export function createMipChain(device: GPUDevice, { format = "rgba16float", maxLevels, dstFormat }: MipChainOptions = {}): MipChain {
  const layout = groupLayout(device, ["tex", "sampler"]);
  const down = fullscreenPipeline(device, layout, FS, [{ format }]);
  const show = dstFormat && dstFormat !== format ? fullscreenPipeline(device, layout, FS, [{ format: dstFormat }]) : down;
  const lin = device.createSampler({ magFilter: "linear", minFilter: "linear" });
  let texture: GPUTexture | undefined;
  let views: GPUTextureView[] = [];
  let groups: GPUBindGroup[] = [];
  return {
    get levels() { return views.length; },
    get texture() { return texture; },
    view: (level) => views[level],
    resize(w, h) {
      texture?.destroy();
      const mipLevelCount = mipLevels(w, h, maxLevels);
      texture = device.createTexture({ size: [w, h], format, mipLevelCount, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
      views = Array.from({ length: mipLevelCount }, (_, baseMipLevel) => texture!.createView({ baseMipLevel, mipLevelCount: 1 }));
      groups = views.map((v) => bindGroup(device, layout, [v, lin]));
    },
    encode(encoder, src, dst, level = views.length - 1) {
      fullscreenPass(encoder, views[0], down, bindGroup(device, layout, [src, lin]));
      for (let i = 1; i < views.length; i++) fullscreenPass(encoder, views[i], down, groups[i - 1]);
      if (dst) fullscreenPass(encoder, dst, show, groups[Math.min(level, views.length - 1)]);
    },
    destroy() { texture?.destroy(); texture = undefined; },
  };
}
