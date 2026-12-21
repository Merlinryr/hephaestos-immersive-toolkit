# M06: Passes and simulations

**State:** Planned
**Goal:** A set of plug-and-play passes and simulations that scenes wire in a few lines.

## Relations
- Depends on: [M05](M05_ASSETS.md)
- Enables: [M07](M07_REFERENCE_AND_RELEASE.md)

## Requirements
- [ ] R1: Every pass follows `create(device, opts) → { resize, encode(encoder, src, dst) }` and owns its textures (D6).
- [ ] R2: Light passes: mip chain, bloom pyramid, final grade (exposure, tonemap, saturation, contrast, vignette, grain, dither).
- [ ] R3: TAA with YCoCg neighbourhood clamping and Catmull-Rom history.
- [ ] R4: Shadow map with PCF and PCSS kernels.
- [ ] R5: Fog: analytic height fog and a short raymarched volumetric option.
- [ ] R6: `sim/fluid`: pointer stable-fluids, as a graph module.
- [ ] R7: `sim/particles`: GPU particles with capacity, fed by the fluid or by forces.
- [ ] R8: Heavy passes are optional imports and never enter a bundle by default (D13).

## Verification (built right)
- [ ] V1: Each pass has a golden image test through `capture.frame()`.
- [ ] V2: GPU timing per pass is reported in the debug panel; the light pass set fits 2 ms at 1080p on a mid-range laptop.
- [ ] V3: Adding bloom + grade to the template scene takes under 10 lines.

## Validation (built the right thing)
- [ ] VA1: The author builds two different scenes from the same passes, and they look distinct.

## Log
- 2026-12-21: Record created.
