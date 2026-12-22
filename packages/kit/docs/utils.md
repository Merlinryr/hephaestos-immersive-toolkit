# utils

`hephaestos-core/utils` holds small WebGPU helpers.

```ts
import type { SceneContext } from "hephaestos-core/shell";
import { bindGroup, fullscreenPass, fullscreenPipeline, groupLayout, uniformBlock } from "hephaestos-core/utils";

export function gradient({ device, context, format, own }: SceneContext) {
  const u = uniformBlock(["time"]);
  const buffer = device.createBuffer({ size: u.data.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  own(() => buffer.destroy());
  const layout = groupLayout(device, ["uniform"]);
  const pipeline = fullscreenPipeline(device, layout, /* wgsl */ `
    @group(0) @binding(0) var<uniform> time: vec4f;
    @fragment fn fs(in: VsOut) -> @location(0) vec4f { return vec4f(in.uv, 0.5 + 0.5 * sin(time.x), 1.0); }`, [{ format }]);
  const group = bindGroup(device, layout, [buffer]);
  return {
    draw(_dt: number, time: number) {
      u.set("time", time);
      device.queue.writeBuffer(buffer, 0, u.data);
      const encoder = device.createCommandEncoder();
      fullscreenPass(encoder, context.getCurrentTexture().createView(), pipeline, group);
      device.queue.submit([encoder.finish()]);
    },
  };
}
```

- `uniformBlock(names)`: `f32` values by name. A `vec3f` in WGSL has other alignment, so use single floats.
- `bindGroup(device, layout, resources)`: bindings follow the list order.
- `groupLayout(device, kinds)`: kinds are `tex`, `depth`, `sampler`, `compare`, `nearest`, `uniform`, `storage`, `read`, `image`.
- `fullscreenPipeline`: adds a vertex shader that gives `VsOut { pos, uv }`.
- `fullscreenVS`, `fullscreenUvVS`: the same triangle as WGSL text.
- `uniformStruct(name, values)` and `packUniforms(values)`: the WGSL struct and its data from one object. Values are `f32`, `vec2f` or `vec4f`.
- `bufferFrom(device, data, usage)`: a buffer with its first data.
- `seededRandom(seed)`: the same random values each time.
- `checkShader`, `pixelRatio`, `clampDelta`, `snapRate`, `workgroups`, `additive`, `hexToRgba`: used by the kit and free to use.
