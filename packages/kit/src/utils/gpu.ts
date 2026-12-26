export type Resource = GPUBuffer | GPUTextureView | GPUSampler;

export const bindGroup = (device: GPUDevice, layout: GPUBindGroupLayout, resources: Resource[]) =>
  device.createBindGroup({
    layout,
    entries: resources.map((r, binding) => ({
      binding,
      resource: r instanceof GPUBuffer ? { buffer: r } : r,
    })),
  });

export const fullscreenVS = /* wgsl */ `
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}`;

export function fullscreenPass(
  encoder: GPUCommandEncoder,
  view: GPUTextureView,
  pipeline: GPURenderPipeline,
  group?: GPUBindGroup,
  clearValue: GPUColor = [0, 0, 0, 1],
) {
  const pass = encoder.beginRenderPass({
    colorAttachments: [{ view, clearValue, loadOp: "clear", storeOp: "store" }],
  });
  pass.setPipeline(pipeline);
  if (group) pass.setBindGroup(0, group);
  pass.draw(3);
  pass.end();
}

export async function checkShader(module: GPUShaderModule, label = "shader") {
  const { messages } = await module.getCompilationInfo();
  return messages
    .filter((m) => m.type === "error")
    .map((m) => `${label}:${m.lineNum}:${m.linePos} ${m.message}`);
}

export const fullscreenUvVS = /* wgsl */ `
struct VsOut { @builtin(position) pos: vec4f, @location(0) uv: vec2f }
@vertex fn vs(@builtin(vertex_index) i: u32) -> VsOut {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return VsOut(vec4f(p * 2.0 - 1.0, 0.0, 1.0), vec2f(p.x, 1.0 - p.y));
}`;

const KINDS = {
  tex: { texture: {} },
  depth: { texture: { sampleType: "depth" } },
  depthMs: { texture: { sampleType: "depth", multisampled: true } },
  sampler: { sampler: {} },
  compare: { sampler: { type: "comparison" } },
  nearest: { sampler: { type: "non-filtering" } },
  uniform: { buffer: {} },
  storage: { buffer: { type: "storage" } },
  read: { buffer: { type: "read-only-storage" } },
  image: { storageTexture: { access: "write-only", format: "rgba16float" } },
} as const satisfies Record<string, Omit<GPUBindGroupLayoutEntry, "binding" | "visibility">>;

// visibility: 1 vertex, 2 fragment, 4 compute
export const groupLayout = (device: GPUDevice, kinds: (keyof typeof KINDS)[], visibility = 6) =>
  device.createBindGroupLayout({ entries: kinds.map((k, binding) => ({ binding, visibility, ...KINDS[k] })) as GPUBindGroupLayoutEntry[] });

export function fullscreenPipeline(
  device: GPUDevice,
  layout: GPUBindGroupLayout,
  code: string,
  targets: GPUColorTargetState[],
  entryPoint = "fs",
  constants?: Record<string, number>,
) {
  const module = device.createShaderModule({ code: fullscreenUvVS + code });
  return device.createRenderPipeline({
    layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }),
    vertex: { module },
    fragment: { module, entryPoint, targets, constants },
  });
}

export const additive: GPUBlendState = {
  color: { srcFactor: "one", dstFactor: "one" },
  alpha: { srcFactor: "one", dstFactor: "one" },
};

export const workgroups = (n: number, size: number) => Math.max(1, Math.ceil(n / size));

export function bufferFrom(device: GPUDevice, data: ArrayBufferView, usage: GPUBufferUsageFlags) {
  const buffer = device.createBuffer({ size: Math.ceil(data.byteLength / 4) * 4, usage, mappedAtCreation: true });
  new Uint8Array(buffer.getMappedRange()).set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
  buffer.unmap();
  return buffer;
}
