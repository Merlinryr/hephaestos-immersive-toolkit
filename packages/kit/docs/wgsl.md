# wgsl

`hephaestos-core/wgsl` holds WGSL text with no bindings. Join the parts that you need.

```ts
import { agx, hash, noise, srgb } from "hephaestos-core/wgsl";

export const code = /* wgsl */ `${hash}${noise}${srgb}${agx}
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let light = vec3f(2.0, 0.8, 0.3) * fbm2(p.xy * 0.01, 4u);
  return vec4f(linearToSrgb(agxToneMapLinear(light)) + dither8(p.xy), 1.0);
}`;
```

| Export | Functions | Needs |
|---|---|---|
| `hash` | `hashPcg`, `hashFloat`, `hash12`, `hash22`, `hash13`, `dither8` | |
| `noise` | `noise2`, `noise3`, `fbm2`, `fbm3` | `hash` |
| `srgb` | `srgbToLinear`, `linearToSrgb` | |
| `luminance` | `luminance709` | |
| `agx` | `agxToneMapLinear` | |
| `pbrNeutral` | `pbrNeutralToneMap` | |
| `ycocg` | `rgbToYcocg`, `ycocgToRgb` | |
| `lens` | `cocRadius`, `discBlur` | |

Three more modules have their own path, because each one also needs a texture:

- `wgsl/film`: `filmTable` makes a thin-film colour table. Read it in WGSL with `filmReflectance` from `filmLookup`.
- `wgsl/noise-texture`: `createNoiseTexture` makes a random texture. `noiseTex2`, `noiseTex3` and `noiseTexSmooth` from `noiseTexture` read it. They cost less than `noise2` and `noise3`.
- `wgsl/wind`: `windGust` and `windClouds` read one moving field at a ground position. Use the same `travel` for grass, leaves, cloth and particles, so that a gust crosses the whole scene. It needs `noiseTexture`.

```ts
import { WIND_PERIOD } from "hephaestos-core/wgsl/wind";

const travel = [0, 0];
export function blow(direction: [number, number], speed: number, dt: number) {
  for (const i of [0, 1]) travel[i] = (travel[i] + direction[i] * speed * dt) % WIND_PERIOD;
  return travel;
}
```

Tone map one time, at the end. Encode to sRGB after it.
