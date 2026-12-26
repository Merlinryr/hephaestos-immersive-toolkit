# passes

`hephaestos-core/passes` holds screen passes. All have the same form: `create(device, options)` returns `{ resize, encode, destroy }`. A pass owns its textures and nothing else.

```ts
import { createBloom } from "hephaestos-core/passes/bloom";
import { createGrade } from "hephaestos-core/passes/grade";
import type { SceneContext } from "hephaestos-core/shell";

export function post({ device, format, own }: SceneContext) {
  const bloom = createBloom(device, { intensity: 0.2 });
  const grade = createGrade(device, { format, tonemap: "agx" });
  own(() => { bloom.destroy(); grade.destroy(); });
  return {
    resize(w: number, h: number) { bloom.resize(w, h); grade.resize(w, h); },
    encode(encoder: GPUCommandEncoder, scene: GPUTextureView, temp: GPUTextureView, screen: GPUTextureView, time: number) {
      bloom.encode(encoder, scene, temp);
      grade.encode(encoder, temp, screen, time);
    },
  };
}
```

`scene` and `temp` are `rgba16float` textures of canvas size with `RENDER_ATTACHMENT | TEXTURE_BINDING`. Each pass has a live `settings` object.

| Path | Pass | Notes |
|---|---|---|
| `passes/bloom` | `createBloom` | HDR in, HDR out |
| `passes/grade` | `createGrade` | Last pass. Tone map, vignette, grain, sRGB, dither |
| `passes/mipchain` | `createMipChain` | Blurred levels of one texture |
| `passes/timing` | `createGpuTimer` | GPU time per pass. Give the result to `setPassTimings` |
| `passes/taa` | `createTaa` | Offset the camera with `halton23(frame)`. Call `reset()` after a cut |
| `passes/shadow` | `createShadowMap` | `shadowPcf` and `shadowPcss` are the WGSL filters |
| `passes/fog` | `createFog` | `analytic` or `volumetric`. Needs depth |
| `passes/ao` | `createAo` | Contact shade. `radius` in world units. Needs depth. `composite: false` gives only `view` |
| `passes/dof` | `createDof` | Depth of field. `focus` and `range` in world units. Needs depth |

`hephaestos-core/passes` exports the first four. Import the others by path.

`fog`, `ao` and `dof` get `{ depth, invViewProj, camera }` as the last argument of `encode`. For a depth texture with `sampleCount: 4`, create them with `multisampled: true`.

The defaults are neutral: black occlusion, no colour tint. To set a mood, change `tint` in `createAo`, or `shadowTint` and `highlightTint` in `createGrade`. For painted, cel and ink looks, see [stylized](stylized.md).

Order: scene, `ao`, `fog`, `dof`, `bloom`, `grade`.
