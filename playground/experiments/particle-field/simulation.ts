import type { SceneContext } from "hephaestos-core/shell";
import { bindGroup, groupLayout, workgroups, type Resource } from "hephaestos-core/utils";
import { hash, noise, srgb } from "hephaestos-core/wgsl";
import studio from "../../shaders/studio.wgsl?raw";
import { coasts } from "./coasts";
import common from "./params.wgsl?raw";
import earth from "./earth.wgsl?raw";
import fluid from "./fluid.wgsl?raw";
import field from "./field.wgsl?raw";

const columns = 192, rowsOfLights = 128;
export const latticeSize = columns * rowsOfLights;
export const count = latticeSize * 6;
export const params = `const columns = ${columns}u; const rowsOfLights = ${rowsOfLights}u;\n` + common;
const volumeSize: [number, number, number] = [64, 36, 40];
const parallels = 4096;

export function createSimulation({ device, own, shader }: SceneContext, uniform: GPUBuffer, linear: GPUSampler) {
  const storage = (size: number) => device.createBuffer({ size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  const globe = storage(count * 16);
  const grains = storage(count * 48);
  own(() => globe.destroy());
  own(() => grains.destroy());

  const module = shader(hash + noise + earth, "Continents");
  const layout = groupLayout(device, ["read", "storage", "storage"], GPUShaderStage.COMPUTE);
  const pipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [layout] });
  const coast = storage(coasts.byteLength);
  const rows = storage(parallels * 256);
  device.queue.writeBuffer(coast, 0, coasts);
  const group = bindGroup(device, layout, [coast, rows, globe]);
  const init = device.createCommandEncoder();
  const precompute = init.beginComputePass();
  for (const [entryPoint, n] of [["parallels", parallels / 64], ["seed", count / 128]] as const) {
    precompute.setPipeline(device.createComputePipeline({ layout: pipelineLayout, compute: { module, entryPoint } }));
    precompute.setBindGroup(0, group);
    precompute.dispatchWorkgroups(n);
  }
  precompute.end();
  device.queue.submit([init.finish()]);
  coast.destroy();
  rows.destroy();

  const volume = () => {
    const tex = device.createTexture({
      size: volumeSize, dimension: "3d", format: "rgba16float",
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING,
    });
    own(() => tex.destroy());
    return tex.createView();
  };
  const flow = volume(), temp = volume(), a = volume(), b = volume();
  const solver = shader(params + fluid, "3D fluid");
  const [nx, ny, nz] = volumeSize.map((n) => workgroups(n, 4));
  const kernel = (module: GPUShaderModule, entryPoint: string, ...sets: Resource[][]) => {
    const pipe = device.createComputePipeline({ layout: "auto", compute: { module, entryPoint } });
    const groups = sets.map((set) => bindGroup(device, pipe.getBindGroupLayout(0), set));
    const shape: [number, number, number] = module === solver ? [nx, ny, nz] : [workgroups(count, 128), 1, 1];
    return (pass: GPUComputePassEncoder, index = 0) => {
      pass.setPipeline(pipe);
      pass.setBindGroup(0, groups[index]);
      pass.dispatchWorkgroups(...shape);
    };
  };
  const advect = kernel(solver, "advect", [flow, temp, uniform, linear]);
  const divergence = kernel(solver, "divergence", [temp, a]);
  const pressure = kernel(solver, "jacobi", [a, b], [b, a]);
  const project = kernel(solver, "project", [temp, flow, uniform, linear, a]);
  const update = kernel(shader(hash + noise + srgb + studio + params + field, "Particle field"), "evolve", [uniform, globe, flow, linear, grains]);

  return {
    grains,
    step(pass: GPUComputePassEncoder, active: boolean) {
      if (active) {
        advect(pass);
        divergence(pass);
        for (let i = 0; i < 20; i++) pressure(pass, i % 2);
        project(pass);
      }
      update(pass);
    },
  };
}
