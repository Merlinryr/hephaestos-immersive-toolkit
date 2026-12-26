import { generateMips } from "hephaestos-core/assets/texture";
import { bindGroup, fullscreenPass, fullscreenUvVS, packUniforms, uniformStruct } from "hephaestos-core/utils";
import type { SceneContext } from "hephaestos-core/shell";
import { hash } from "hephaestos-core/wgsl";
import { material } from "./settings";
import relief from "./relief.wgsl?raw";
import stones from "./stones.wgsl?raw";

export const size = 4096;
export const tile = Math.PI; // world length of one repeat
export const topLevel = 8;

// The 4K material: every texture comes from the shaders, no image files. render() draws it from the current settings.
export async function createMaterial({ device, own, shader }: SceneContext) {
  const texture = (format: GPUTextureFormat, mipLevelCount = 1) => {
    const t = device.createTexture({ size: [size, size], format, mipLevelCount, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
    own(() => t.destroy());
    return t;
  };
  const buffer = device.createBuffer({ size: packUniforms(material).byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  own(() => buffer.destroy());
  const mips = Math.log2(size) + 1;
  const raw = texture("r32float");
  const height = texture("r16float"), peaks = texture("r16float", topLevel + 1);
  const slope = texture("rg16float", mips), albedo = texture("rgba8unorm-srgb", mips), ao = texture("r8unorm", mips);

  const pipeline = (module: GPUShaderModule, entryPoint: string, targets: GPUTexture[]) => device.createRenderPipelineAsync({
    layout: "auto", vertex: { module }, fragment: { module, entryPoint, targets: targets.map(({ format }) => ({ format })) },
  });
  const stone = shader(fullscreenUvVS + hash + uniformStruct("Material", material) + stones, "stones");
  const reliefs = shader(`${fullscreenUvVS}${hash}const tile = ${tile}; const aoDepth = 0.13;\n${relief}`, "relief");
  const [carve, derive, base, up] = await Promise.all([
    pipeline(stone, "fs", [raw, albedo]),
    pipeline(reliefs, "fs", [height, slope, ao]),
    pipeline(reliefs, "base", [peaks]),
    pipeline(reliefs, "up", [peaks]),
  ]);

  const level = (t: GPUTexture, baseMipLevel = 0) => t.createView({ baseMipLevel, mipLevelCount: 1 });
  const from = (p: GPURenderPipeline, source: GPUTextureView | GPUBuffer) => bindGroup(device, p.getBindGroupLayout(0), [source]);
  const draw = (encoder: GPUCommandEncoder, p: GPURenderPipeline, targets: GPUTexture[], group: GPUBindGroup) => {
    const pass = encoder.beginRenderPass({ colorAttachments: targets.map((t) => ({ view: level(t), loadOp: "clear", storeOp: "store" })) });
    pass.setPipeline(p);
    pass.setBindGroup(0, group);
    pass.draw(3);
    pass.end();
  };
  function render() {
    device.queue.writeBuffer(buffer, 0, packUniforms(material));
    const encoder = device.createCommandEncoder();
    draw(encoder, carve, [raw, albedo], from(carve, buffer));
    draw(encoder, derive, [height, slope, ao], from(derive, raw.createView()));
    // From the 16-bit height, so that a peak is never below the height that the ray reads.
    fullscreenPass(encoder, level(peaks), base, from(base, height.createView()));
    for (let i = 1; i <= topLevel; i++) fullscreenPass(encoder, level(peaks, i), up, from(up, level(peaks, i - 1)));
    device.queue.submit([encoder.finish()]);
    for (const t of [slope, albedo, ao]) generateMips(device, t);
  }
  return { maps: [height, peaks, slope, albedo, ao].map((t) => t.createView()), render };
}
