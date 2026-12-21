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
