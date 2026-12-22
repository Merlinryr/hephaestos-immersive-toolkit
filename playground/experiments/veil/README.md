# The Veil

A thin-film veil over a windy meadow. This file records the techniques that stay in the experiment and how to copy them.

## Already in the kit

| Technique | Import |
|---|---|
| Thin-film reflectance table and lookup | `@hephaestos/kit/wgsl/film` |
| Texture-based value noise | `@hephaestos/kit/wgsl/noise-texture` |
| Thin-lens blur radius and disc blur | `lens` in `@hephaestos/kit/wgsl` |
| Uniform struct and data from one object, seeded random, buffer from data | `@hephaestos/kit/utils` |

`noise.wgsl`, `flow()` and `coc()` only bind these functions to the scene resources.

## Frame

`landscape.ts` bakes the sky and three tree plates once. Each frame then runs:

1. **Fluid**: the pointer drives `createFluid`. Paused frames skip it.
2. **Meadow**: background, grass, flowers and pollen, with a depth buffer that stores `1 / distance`.
3. **Folds**: height, thickness and coverage of the veil, at half resolution.
4. **Film**: refraction, depth of field and reflection.
5. **Bloom**, then **grade**.

## Recipes to copy

### Grass blades without vertex buffers (`meadow.wgsl`, `blade`)
- The vertex and instance indices are enough to build each blade. `hashPcg` gives the random values.
- Instances run from near to far. The first 41% use 12 vertices, the rest use 6 (`field.ts`).
- The placement width grows with distance, so blades fill the view and few fall outside it.
- `max(halfWidth, pixel * 0.84 * (1 - t))` keeps a minimum width in pixels. This prevents shimmer.
- The blade bends along a circular arc, with a short series for `sin(a) / a`. It keeps its length in strong wind.

### One wind field for all plants (`meadow.wgsl`, `air`)
- `air(xz)` returns the sway and the gust front at a ground position. Grass, flowers, pollen and the oak all read it, so a gust crosses the whole scene.
- `wind` is accumulated time multiplied by speed. A speed change does not cause a jump.

### Wind on a baked tree (`landscape.ts`, `background` in `meadow.wgsl`)
- Three plates: all foliage, wood, and the foliage in front of the wood.
- Each frame moves the plates by different offsets. The full foliage plate fills the gaps when the front leaves move.
- The plates have premultiplied alpha. Composite them in the order foliage, wood, front foliage.
- Limit: the camera can only move a small distance, because the plates are flat.

### Baked cloudscape (`sky.wgsl`)
- A 44-step raymarch with three light samples per step. It is too slow for each frame, so it renders once into a 2560×1344 plate.
- The plate is larger than the view. Reflections in the veil read it too.
- A hash offset on the ray start replaces bands with noise.
- `hills` raymarches the far forest with steps that grow with distance.
- Colors, sun and cloud gaps are set for this frame.

### Height with split precision (`folds.wgsl`, `membrane.wgsl`)
- `rgba16float` is too coarse for the small height differences that make normals.
- Store `hi = quantizeToF16(h)` and `(h - hi) * 1024` in two channels. Take the difference per channel, then add: `dot(a.xy - b.xy, vec2f(1, 1 / 1024))`.
- Both parts are linear, so bilinear filtering stays correct.

### Fluid dye as displacement (`veil.ts`, `folds.wgsl`)
- Put the pointer velocity in the dye color. The flow carries it and `dyeDissipation` returns it to zero.
- Subtract the dye from the UV before the noise. The surface follows the pointer and then goes back to rest.

### Bent flowers (`flora.wgsl`, `arch`)
- `arch` bends one span of a mesh into a circular arc and returns the rotation for the normals. The part after the span stays rigid.
- Each flower uses it twice: for the neck and for the stem.

### Pollen without a simulation (`pollen.wgsl`)
- The position is a function of the instance index and time, so there is no storage buffer.
- `coc()` increases the sprite size, and the light drops with the area. Out-of-focus motes keep their total energy.

### Handheld camera (`veil.ts`, `render`)
- Sums of sines at unrelated rates move aim, position and roll. `shift` moves near objects more than far ones.

## Scene only

Copy these as a starting point, but expect to tune them again:

- `environment()`: the lights that the veil reflects.
- `grade.wgsl`: AgX with a cool-to-warm split tone. Use `createGrade` when you do not need the split tone.
- `bark()`, `utils/oak.ts`, `utils/flowers.ts`: procedural oak and flower meshes.
- `land()`, `shade()`, `beamAt()`: ground shape and light, set for this composition.

## Check

`pnpm build`, then `pnpm --filter playground test:veil`. It confirms that each setting has a control and changes the frame.
