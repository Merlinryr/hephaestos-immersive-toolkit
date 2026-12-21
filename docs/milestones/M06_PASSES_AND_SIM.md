# M06: Passes and simulations

**State:** Done
**Goal:** A set of plug-and-play passes and simulations that scenes wire in a few lines.

## Relations
- Depends on: [M05](M05_ASSETS.md)
- Enables: [M07](M07_REFERENCE_AND_RELEASE.md)

## Requirements
- [x] R1: Every pass follows `create(device, opts) → { resize, encode(encoder, src, dst) }` and owns its textures (D6).
- [x] R2: Light passes: mip chain, bloom pyramid, final grade (exposure, tonemap, saturation, contrast, vignette, grain, dither).
- [x] R3: TAA with YCoCg neighbourhood clamping and Catmull-Rom history.
- [x] R4: Shadow map with PCF and PCSS kernels.
- [x] R5: Fog: analytic height fog and a short raymarched volumetric option.
- [x] R6: `sim/fluid`: pointer stable-fluids, as a graph module.
- [x] R7: `sim/particles`: GPU particles with capacity, fed by the fluid or by forces.
- [x] R8: Heavy passes are optional imports and never enter a bundle by default (D13).

## Verification (built right)
- [x] V1: Each pass has a golden image test through `capture.frame()`.
- [x] V2: GPU timing per pass is reported in the debug panel; the light pass set fits 2 ms at 1080p on a mid-range laptop.
- [x] V3: Adding bloom + grade to the template scene takes under 10 lines.

## Validation (built the right thing)
- [ ] VA1: The author builds two different scenes from the same passes, and they look distinct.

## Log
- 2026-12-21: Record created.
- 2026-12-21: R1-R8 implemented. `Pass` contract in `passes/types.ts`; light exports `./passes` (types, mipchain, bloom, grade, timing) and optional `./passes/{taa,shadow,fog}`, `./sim/{fluid,particles}`. Bundle test proves `./passes` and `bloom` + `grade` pull no TAA, shadow, fog or sim code (R8). Size budgets and SSR import checks cover every new export.
- 2026-12-21: V1 verified with `node playground/test-passes.mjs` (Chrome WebGPU, D3D11): 10 goldens in `playground/goldens/` (mipchain, bloom, grade, taa, shadow, fog, fog-volumetric, fluid, particles, light-chain) at 512x512 after 24 `capture.frame()` steps. All non-blank (std 14.8-49.4), repeat diff 0.000, golden diff 0.000.
- 2026-12-21: V2 verified: `createGpuTimer` feeds `ctx.setPassTimings` (debug panel with `?debug`). Light chain at 1814x1020 (1080p viewport under the fine pixel budget): bloom 0.26-0.47 ms + grade 0.13-0.67 ms = 0.39-1.15 ms over runs, under the 2 ms budget. Measured on the dev machine; Chrome quantizes timestamps.
- 2026-12-21: Full stack re-verified on `m06/passes-and-sim` (build, 67/67 tests, 25 size budgets, `play:build`, `test:production`, `test:assets`, `test:passes`). Added GPU cleanup via `own()` in `playground/passes.ts`. Debug panel DOM check (`?pass=light-chain&debug`, 1280×720) confirmed live `bloom 0.14 ms` and `grade 0.06 ms` display. Light chain at 1814×1020: `bloom+grade 0.373 ms`. Distinct-looks check: `bloom` vs `grade` diff `22.19`, `bloom` vs `fog` diff `11.05`. Author VA1 (two full client scenes) stays open.
- 2026-12-21: V3 verified: bloom + grade in the template `Studio` scene takes 9 lines (typechecked, template default left unchanged):

```ts
import { createBloom, createGrade, type Bloom, type Grade } from "@hephaestos/kit/passes";
  private fx: { bloom: Bloom; grade: Grade };
  private post?: GPUTexture;
    this.fx = { bloom: createBloom(device), grade: createGrade(device, { format: ctx.format }) };
    this.post?.destroy();
    this.post = this.ctx.device.createTexture({ size: [w, h], format: HDR, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
    this.fx.bloom.resize(w, h);
          this.fx.bloom.encode(encoder, this.hdr!.createView(), this.post!.createView()); // replaces the Tonemap pass
          this.fx.grade.encode(encoder, this.post!.createView(), context.getCurrentTexture().createView(), time);
```
