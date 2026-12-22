import type { SceneContext } from "@hephaestos/kit/shell";
import { createShadowMap, shadowPcf, snapOrthoLightMatrix } from "@hephaestos/kit/passes/shadow";
import { bindGroup, bufferFrom, fullscreenPass, fullscreenPipeline, groupLayout } from "@hephaestos/kit/utils";
import { hash, noise } from "@hephaestos/kit/wgsl";
import { createNoiseTexture, noiseTexture } from "@hephaestos/kit/wgsl/noise-texture";
import { growOak } from "./utils/oak";
import space from "./space.wgsl?raw";
import field from "./noise.wgsl?raw";
import sky from "./sky.wgsl?raw";
import oak from "./oak.wgsl?raw";

export async function landscape({ device, own, shader }: SceneContext, hdr: GPUTextureFormat) {
  function plate(width: number, height: number, format: GPUTextureFormat) {
    const texture = device.createTexture({
      size: [width, height], format, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    });
    own(() => texture.destroy());
    return texture.createView();
  }
  const encoder = device.createCommandEncoder();
  const random = createNoiseTexture(device, encoder);
  own(random.destroy);
  const clouds = plate(2560, 1344, hdr);
  const skyLayout = groupLayout(device, ["tex", "sampler"]);
  const skyPipeline = fullscreenPipeline(device, skyLayout, hash + noise + space + noiseTexture + field + sky, [{ format: hdr }]);
  fullscreenPass(encoder, clouds, skyPipeline, bindGroup(device, skyLayout, [random.view, random.sampler]));

  const mesh = growOak();
  const vertices = bufferFrom(device, mesh.vertices, GPUBufferUsage.VERTEX);
  const indices = bufferFrom(device, mesh.indices, GPUBufferUsage.INDEX);
  const clusters = bufferFrom(device, mesh.clusters, GPUBufferUsage.VERTEX);
  const shadow = createShadowMap(device);
  const light = bufferFrom(device, snapOrthoLightMatrix([0.305, -0.402, -1.78], [0, 5, 0], 10, shadow.size), GPUBufferUsage.UNIFORM);
  const module = shader(hash + noise + shadowPcf + space + oak, "Oak");
  const buffers: GPUVertexBufferLayout[] = [{
    arrayStride: 32, attributes: [
      { shaderLocation: 0, offset: 0, format: "float32x3" },
      { shaderLocation: 1, offset: 12, format: "float32x3" },
      { shaderLocation: 2, offset: 24, format: "float32x2" },
    ],
  }];
  const depthStencil: GPUDepthStencilState = { format: "depth16unorm", depthWriteEnabled: true, depthCompare: "less" };
  const format = "rgba8unorm-srgb";
  const pipelines = (["vertex", "instance"] as const).map((stepMode) => {
    const input = [{ ...buffers[0], stepMode }];
    const caster = device.createRenderPipeline({
      layout: "auto", vertex: { module, buffers: input, entryPoint: "caster" },
      depthStencil: { ...depthStencil, format: shadow.format },
    });
    const tree = device.createRenderPipeline({
      layout: "auto", vertex: { module, buffers: input, entryPoint: "vs" }, fragment: { module, targets: [{ format }] },
      multisample: { count: 4 }, depthStencil,
    });
    return { caster, tree };
  });
  function draw(pass: GPURenderPassEncoder, stage: "caster" | "tree", part: "wood" | "leaves") {
    const resources = stage === "caster" ? [light] : [light, shadow.view, shadow.compareSampler];
    const pipeline = pipelines[part === "wood" ? 0 : 1][stage];
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, bindGroup(device, pipeline.getBindGroupLayout(0), resources));
    if (part === "wood") {
      pass.setVertexBuffer(0, vertices);
      pass.setIndexBuffer(indices, "uint32");
      pass.drawIndexed(mesh.indices.length);
    } else {
      pass.setVertexBuffer(0, clusters);
      pass.draw(12 * 112, mesh.clusters.length / 8);
    }
  }
  shadow.encode(encoder, (pass) => {
    draw(pass, "caster", "wood");
    draw(pass, "caster", "leaves");
  }, undefined);
  const size = { width: 2464, height: 1760 };
  const msaa = { size, sampleCount: 4, usage: GPUTextureUsage.RENDER_ATTACHMENT };
  const color = device.createTexture({ ...msaa, format });
  const depth = device.createTexture({ ...msaa, format: depthStencil.format });
  // Separate plates let the wind move the leaves over the wood. Only the last plate is cut by the wood depth:
  // the full foliage behind the wood fills the cuts when the leaves move.
  const [foliage, wood, canopy] = (["leaves", "wood", "leaves"] as const).map((part, i) => {
    const target = plate(size.width, size.height, format);
    const pass = encoder.beginRenderPass({
      colorAttachments: [{ view: color.createView(), resolveTarget: target, loadOp: "clear", storeOp: "discard" }],
      depthStencilAttachment: {
        view: depth.createView(), depthClearValue: 1, depthLoadOp: i < 2 ? "clear" : "load", depthStoreOp: "store",
      },
    });
    draw(pass, "tree", part);
    pass.end();
    return target;
  });
  device.queue.submit([encoder.finish()]);
  for (const resource of [vertices, indices, clusters, light, shadow, color, depth]) resource.destroy();
  await device.queue.onSubmittedWorkDone();
  return { clouds, foliage, wood, canopy, random: random.view, tile: random.sampler };
}
