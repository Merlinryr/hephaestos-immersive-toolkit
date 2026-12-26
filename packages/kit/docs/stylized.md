# stylized

`hephaestos-core/stylized` holds optional looks: painted, cel and ink. Nothing else in the kit imports these files. A realistic, abstract or data scene does not need them and does not download them.

```ts
import { createBrush } from "hephaestos-core/stylized/brush";
import { createRamp, stylizedLight } from "hephaestos-core/stylized/light";
import { createOutline } from "hephaestos-core/stylized/outline";
import { paintedSurface } from "hephaestos-core/stylized/surface";
import type { SceneContext } from "hephaestos-core/shell";
import { hash } from "hephaestos-core/wgsl";
import { noiseTexture } from "hephaestos-core/wgsl/noise-texture";

export const material = [hash, noiseTexture, stylizedLight, paintedSurface].join("\n");

export function look({ device, own }: SceneContext, depth: GPUTextureView) {
  const ramp = createRamp(device, [[0, [0.3, 0.3, 0.5]], [0.4, [1, 0.95, 0.85]]], 0.05);
  const outline = createOutline(device, { width: 2, multisampled: true });
  const brush = createBrush(device, { radius: 6 });
  own(() => { ramp.destroy(); outline.destroy(); brush.destroy(); });
  return {
    ramp,
    resize(w: number, h: number) { outline.resize(w, h); brush.resize(w, h); },
    encode(encoder: GPUCommandEncoder, scene: GPUTextureView, temp: GPUTextureView, target: GPUTextureView, invViewProj: Float32Array, camera: [number, number, number]) {
      outline.encode(encoder, scene, temp, { depth, invViewProj, camera });
      brush.encode(encoder, temp, target);
    },
  };
}
```

| Path | Use |
|---|---|
| `stylized/light` | `stylizedLight`: `skyLight`, `wrapLight`, `leafLight`, `rampLight`. `createRamp` makes the color ramp: `soft` 0 gives cel bands, 1 gives a gradient |
| `stylized/surface` | `paintedSurface`: `paintSurface` (color wash, worn edges, pits), `paintCover` (moss, snow, dust), `bevelEdge`. Needs `noiseTexture` |
| `stylized/outline` | `createOutline`: ink lines from depth. Put it first, so that fog and blur cover the lines |
| `stylized/brush` | `createBrush`: brush strokes. Put it just before the grade |

- The outline reads the alpha of the scene as line strength. Write alpha 0 from grass or hair, because thin shapes turn into solid ink.
- The outline needs a perspective camera.
- The brush takes 81 taps for each pixel. It is the most expensive pass in the kit, so list it in `degrade`.
- For a look between two styles, use the neutral [passes](passes.md) with other settings first: `tint` in the ambient occlusion, `shadowTint` and `highlightTint` in the grade.

The `styles` experiment in the playground draws one garden in three styles with the same passes.
