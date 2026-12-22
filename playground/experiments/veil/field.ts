import type { SceneContext } from "hephaestos-core/shell";
import { BIN_VERTEX_LAYOUT, unpackBinPosition, uploadBinMesh } from "hephaestos-core/assets/mesh";
import { additive, bufferFrom, fullscreenUvVS } from "hephaestos-core/utils";
import { hash, srgb } from "hephaestos-core/wgsl";
import { settings } from "./controls";
import { pigments, wildflowers } from "./utils/flowers";
import meadow from "./meadow.wgsl?raw";
import flora from "./flora.wgsl?raw";
import pollen from "./pollen.wgsl?raw";

export const bladeCount = 156000;
export const depthFormat = "depth16unorm";

export function field({ device, own, shader }: SceneContext, group: GPUBindGroupLayout, format: GPUTextureFormat, common: string) {
  const { draws, seeds, mesh } = wildflowers();
  const { vertexBuffer, indexBuffer, min, max } = uploadBinMesh(device, mesh, "Wildflowers");
  const plants = bufferFrom(device, seeds, GPUBufferUsage.VERTEX);
  own(() => {
    for (const resource of [vertexBuffer, indexBuffer, plants]) resource.destroy();
  });
  const bounds = `const binMin = vec3f(${min.join(",")}); const binMax = vec3f(${max.join(",")}); const pigments = array(${pigments});`;
  const module = shader(fullscreenUvVS + hash + srgb + common + meadow + bounds + unpackBinPosition + flora + pollen, "Grassland");
  const layout = device.createPipelineLayout({ bindGroupLayouts: [group] });
  const targets = [{ format }];
  const depthStencil: GPUDepthStencilState = { format: depthFormat, depthWriteEnabled: true, depthCompare: "greater" };
  const strip = { topology: "triangle-strip" } as const;
  const background = device.createRenderPipeline({
    layout, vertex: { module, entryPoint: "vs" }, fragment: { module, entryPoint: "background", targets },
    depthStencil: { ...depthStencil, depthCompare: "always" },
  });
  const grass = device.createRenderPipeline({
    layout, vertex: { module, entryPoint: "blade", constants: { bladeCount } },
    fragment: { module, entryPoint: "grass", targets }, primitive: strip, depthStencil,
  });
  const flowers = device.createRenderPipeline({
    layout, vertex: { module, entryPoint: "flower", buffers: [BIN_VERTEX_LAYOUT, {
      arrayStride: 16, stepMode: "instance", attributes: [{ shaderLocation: 3, format: "float32x4", offset: 0 }],
    }] },
    fragment: { module, entryPoint: "floret", targets }, depthStencil,
  });
  const motes = device.createRenderPipeline({
    layout, vertex: { module, entryPoint: "seed" }, primitive: strip,
    fragment: { module, entryPoint: "pollen", targets: [{ format, blend: additive }] },
    depthStencil: { ...depthStencil, depthWriteEnabled: false },
  });
  const near = Math.floor(bladeCount * 0.41) + 1;
  return (pass: GPURenderPassEncoder, land: GPUBindGroup) => {
    pass.setPipeline(background);
    pass.setBindGroup(0, land);
    pass.draw(3);
    pass.setPipeline(grass);
    pass.draw(12, near);
    pass.draw(6, bladeCount - near, 0, near);
    pass.setPipeline(flowers);
    pass.setVertexBuffer(0, vertexBuffer);
    pass.setVertexBuffer(1, plants);
    pass.setIndexBuffer(indexBuffer, "uint32");
    const density = Math.max(0, Math.min(1, settings.flowers));
    for (const d of draws) pass.drawIndexed(d.count, Math.round(density * d.instances), d.start, 0, d.offset);
    pass.setPipeline(motes);
    pass.draw(4, Math.round(settings.pollen * 700));
  };
}
