import type { SceneContext } from "hephaestos-core/shell";
import { bindGroup, groupLayout, workgroups } from "hephaestos-core/utils";
import { hash, noise } from "hephaestos-core/wgsl";
import code from "./fluid.wgsl?raw";

const grid = 256, detail = 768;
const iterations = 32; // even: the last result is then in `pressure`

// Not the kit fluid: this one needs solid columns, and pushes that change the fog height.
export function createFluid({ device, own, shader }: SceneContext, common: string, uniform: GPUBuffer, bodies: GPUBuffer, linear: GPUSampler) {
  const texture = (size: number) => {
    const t = device.createTexture({
      size: [size, size], format: "rgba16float",
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST,
    });
    own(() => t.destroy());
    return t;
  };
  const [velocity, moved, pressure, relaxed, fog, carried] = Array.from({ length: 6 }, () => texture(grid));
  const surface = texture(detail);
  const module = shader(`const grid = ${grid};\n${common}${hash}${noise}${code}`, "Fog fluid");
  const layout = groupLayout(device, ["uniform", "read", "sampler", "tex", "tex", "image"], GPUShaderStage.COMPUTE);
  const pipelineLayout = device.createPipelineLayout({ bindGroupLayouts: [layout] });
  const kernel = (entryPoint: string, a: GPUTexture, b: GPUTexture, out: GPUTexture) => {
    const pipeline = device.createComputePipeline({ layout: pipelineLayout, compute: { module, entryPoint } });
    const group = bindGroup(device, layout, [uniform, bodies, linear, a.createView(), b.createView(), out.createView()]);
    const n = workgroups(out.width, 8);
    return (pass: GPUComputePassEncoder) => {
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, group);
      pass.dispatchWorkgroups(n, n);
    };
  };
  const relax = [kernel("jacobi", pressure, pressure, relaxed), kernel("jacobi", relaxed, relaxed, pressure)];
  const steps = [
    kernel("advect", velocity, velocity, moved),
    kernel("divergence", moved, fog, pressure),
    ...Array.from({ length: iterations }, (_, i) => relax[i % 2]),
    kernel("project", moved, pressure, velocity),
    kernel("transport", fog, velocity, carried),
    kernel("surface", carried, velocity, surface),
  ];
  return {
    surface: surface.createView(),
    encode(encoder: GPUCommandEncoder, timestampWrites?: GPUComputePassTimestampWrites) {
      const pass = encoder.beginComputePass({ timestampWrites });
      for (const step of steps) step(pass);
      pass.end();
      encoder.copyTextureToTexture({ texture: carried }, { texture: fog }, [grid, grid]);
    },
  };
}
