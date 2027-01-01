---
name: hephaestos-workflow
description: End-to-end procedural WebGPU + WGSL workflow used across Hephaestos scenes and experiments on hephaestos-core. Use when creating, structuring, refactoring, profiling, or verifying a scene — choosing graph-driven (scene.json) vs direct-mount architecture, WGSL ?raw concatenation and uniform packing, startup GPU baking, vertex-bufferless procedural geometry, BinMesh quantized meshes, compute fluids/particles, lazy ?debug panels, GPU timing, and headless Playwright WebGPU tests.
---

# Hephaestos Workflow

Exact workflow distilled from the Hephaestos toolkit template, showcase site, and playground experiments. Load only the reference file you need:

| Topic | File |
|---|---|
| Scene shapes (`scene.json` graph vs direct-mount), file layout, kit module map, lifecycle, Tiers A/B/C, DOM sync, WebAR, installations | [references/architecture.md](references/architecture.md) |
| WGSL `?raw` assembly order, uniform packing, bind group layouts, `override` specialization, HDR/depth/split-f16 formats, pass order, MSAA/scissor/accumulation | [references/wgsl-pipeline.md](references/wgsl-pipeline.md) |
| Zero-asset procedural patterns: startup GPU baking, max-mipmap pyramids, multi-plate wind impostors, vertex-bufferless geometry, `BinMesh`, shared wind & compute sims | [references/procedural-patterns.md](references/procedural-patterns.md) |
| Proven look recipes: studio SDF + GGX IBL, SilPOM curved relief, optical crystal refraction/TIR, thin-film iridescence, blackbody emission, ground fog, multi-style NPR | [references/materials-looks.md](references/materials-looks.md) |
| Lazy `?debug` panel, inspection views, `createGpuTimer`, mobile/4K budgets, `verify.mjs`, Playwright WebGPU tests, settings wiring, `?capture` video | [references/debug-verify.md](references/debug-verify.md) |

## Golden rules

### Scene structure
1. **Pick the simplest shape that fits.** Use the **graph-driven shape** (`main.ts` + `scene.json` + `scene.ts` + `shaders/`) for sites, heroes, and declarative `degrade` lists. Use the **direct-mount shape** (`<name>.ts` + `settings.ts` + `debug.ts` + `*.wgsl`) for custom multi-pass R&D, live re-bakeable materials, compute solvers, or WebAR loops.
2. **Separate concerns into small files.** Keep tuning values in `scene.json` or `settings.ts`, debug UI in lazy `debug.ts`, one-shot bakes in `bake.ts`/`landscape.ts`, simulations in `simulation.ts`/`fluid.ts`, pure CPU geometry/domain math in `utils/`, and stage-split WGSL in `*.wgsl`.
3. **Never pull in an engine or root export.** Import `hephaestos-core/<subpath>` only; check `node_modules/hephaestos-core/docs/<module>.md` before writing a helper.
4. **Own every resource, abort every listener.** Register every buffer, texture, pass, and timer with `own(...)`; pass `ctx.signal` to every event/input listener so device-loss recovery restarts cleanly.
5. **Model mode and lifecycle as one value.** Never represent state with boolean flags.

### Procedural & baking
6. **Zero external assets by default.** Generate geometry, textures, heightmaps, skies, LUTs, and noise procedurally at startup unless the brief supplies assets.
7. **Bake heavy static work once.** Precompute cloudscapes, 4K/2K surface maps, HBAO, peak pyramids, wind plates, and noise textures (`createNoiseTexture`) at startup; destroy scratch meshes, MSAA targets, and staging buffers after `onSubmittedWorkDone()`.
8. **Use vertex-bufferless GPU geometry for repeated or parametric forms.** Synthesize blades, lathes, rounded solids, sprites, and links from `@builtin(vertex_index)`, `@builtin(instance_index)`, and `hashPcg` with optional near/far LOD splits.
9. **Use quantized `BinMesh` for complex CPU meshes.** Encode with `smoothNormals` + `encodeBinMesh` (16 bytes/vertex), upload via `uploadBinMesh`, unpack in WGSL with `unpackBinPosition`. Reuse pure geometry math for SVG/2D fallbacks when needed.
10. **Share one field across coherent systems.** Drive grass, flowers, pollen, and foliage from one continuous wind field (`hephaestos-core/wgsl/wind`), and push/warp surfaces from one fluid simulation.

### WGSL & uniforms
11. **Assemble WGSL by concatenation in fixed order.** `kit WGSL chunks` → `uniformStruct` / `struct U` + JS numeric constants → shared local headers → entrypoint. No preprocessor.
12. **Generate uniform layout and bytes from one object.** Prefer `uniformStruct` + `packUniforms` (`f32`, `vec2f`, `vec4f` only — no bare `vec3f`) or `uniformBlock` (flat `f32`). Use raw `Float32Array` only for matrix-heavy buffers.
13. **Specialize static variants with WGSL `override` constants.** Pass `constants: { ... }` to `createRenderPipelineAsync` for tone mappers, style switches, or fixed counts instead of duplicating shader files or branching per pixel.
14. **Compile shaders asynchronously in parallel.** Use `ctx.shader(code, label)` and `Promise.all([...createRenderPipelineAsync(...)])`.
15. **Drive all motion from `(dt, time)`.** Wrap `time % 600`, use `seededRandom` for determinism, and `snapRate` for seamless capture loops.

### Passes & performance
16. **Keep intermediate passes linear HDR.** Use `rgba16float` (or `rg11b10ufloat` when `rg11b10ufloat-renderable` is supported). Follow the canonical order: `scene → outline → ao → fog → dof → bloom → brush → grade`. Tone map, sRGB-encode, and `dither8` once at the end.
17. **Zero GPU allocations in `draw`.** Allocate and destroy size-dependent textures and bind groups in `resize(w, h)` (or dedicated offscreen still render size).
18. **Use hardware features before extra passes.** Depth prepass (`writeMask: 0` + `depthCompare: "equal"`), reverse-Z `depth16unorm`, `setScissorRect` split views, constant-alpha running-mean blending, and adaptive resolution (`movingPixels`, `coarsePixels`, half/quarter-res bloom and volumetrics).

### Debug & verification
19. **Keep debug code strictly lazy.** Dynamically `import("./debug")` or `import("hephaestos-core/debug")` inside `mount(..., { debug })` and verify no debug strings leak into main chunks.
20. **Wire every setting and verify with visual tests.** Add inspection view modes (normals, height, AO, shadow, step count), profile with `createGpuTimer`, run Playwright Chrome WebGPU tests (zero console/WGSL errors), verify every setting changes the frame and restores defaults byte-for-byte, and validate accelerated algorithms against a brute-force reference where applicable.

## Companion skills

- **`gpu-gems`**: choose the rendering algorithm, pass layout, and optimization strategy.
- **`shader-craft`**: write, review, and debug WGSL code (tonemapping, noise, AA, mips, NaN guards).
- **`graphics-glossary`**: exact definitions, formulas, trade-offs, and WebGPU hooks for CG/GPU terms.
- **`node_modules/hephaestos-core/docs/<module>.md`**: exact TypeScript signatures for every kit module.
