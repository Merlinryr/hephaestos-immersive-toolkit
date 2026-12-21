# WebGPU Toys teardown

**Date:** 2026-12-21
**Status:** Concluded

## Description
A reverse-engineering study of how Luis Bizarro builds each toy on [webgpu.toys](https://webgpu.toys/): 96 toys, one new toy almost every day since 2026-09-30. The study is based on the shipped Vite bundles of all 96 toys. The bundles were de-minified locally, and 10 of them were read in depth.

## Problem
How does one person ship a new high-quality WebGPU scene almost every day, and what in that method can a reusable immersive toolkit take?

## Research

### Stack
- Every toy uses raw WebGPU, hand-written WGSL, TypeScript and Vite, with one bundle per toy (50 KB to 1 MB). No toy uses Three.js, Babylon.js or TSL, although the site text says "a few on Three.js WebGPU and TSL". Sources: [llms.txt](https://webgpu.toys/llms.txt) and a grep of all 96 bundles.
- The only libraries found are small: `wgpu-matrix`, `webgpu-utils` (greggman: WGSL reflection, mip generation) and the meshoptimizer WASM (decoder and simplifier). Sources: [Rocks](https://webgpu.toys/rocks/) and [Minidiscs](https://webgpu.toys/minidiscs/).
- [Chochin](https://webgpu.toys/chochin/) and Toro are the exception. They bundle *Ink Studio 0.1.0* (MIT, siliconjungle), a CPU authoring and baking kit, and render Gaussian splats at 480×270 into a palette of at most 64 colours.
- A native desktop app in Rust on wgpu plays most toys. Because of this, WGSL is the shared language between web and desktop (from the [llms.txt](https://webgpu.toys/llms.txt) text).

### Shared shell (present in all 96 bundles)
- **Page class.** It owns the toy's lifetime: an `AbortController` signal, a reverse-order cleanup list (`own()`), the fallback UI, a `pagehide` destroy, and the `toys-attach` event so the gallery can embed the toy and destroy it later.
- **GPU boot.** `requestAdapter({powerPreference:'high-performance'})`, then `requestDevice`, then `configure({alphaMode:'opaque'})`. Device loss and `uncapturederror` lead to destroy plus fallback.
- **Frame loop class.** Its options are `draw(dt)`, `coarsePixels`/`finePixels`, `maximumDelta` and `maximumPending`.
  - DPR is set from a **pixel budget**, not from a quality preset: `min(2, dpr, sqrt(budget / viewportArea))`. Meadow uses 0.95 MP for touch screens and 1.85 MP for mouse screens.
  - It caps the number of frames in flight with `onSubmittedWorkDone`.
  - It pauses on `visibilitychange`. Errors lead to destroy plus fallback.
- **Capture mode.** `?capture&ratio=&frames=&at=` turns off rAF and exposes `window.capture.frame()`, which steps exactly 1/60 s and waits for the GPU. A headless recorder uses this to make `og.mp4`, the `/videos/loops/*.mp4` clips, and the video atlas that textures the gallery's chrome spheres.
- **Seamless loops.** WGSL snaps every animation rate to a whole number of cycles: `round(rate / (2π/cycle)) * (2π/cycle)`. A loop of `frames` frames therefore wraps without a seam.
- **Debug panel.** The page class takes a `controls` option that lazy-loads a `Controls` panel and optional `debug` handles. `?capture` also exposes the toy's objects on `window`. The panel code never enters the main bundle.
- **Fallback.** The only fallback is a message: "WebGPU not supported", or "The GPU connection was lost. Reload to restart." There are no quality tiers beyond the pixel budget, and no error reporting.

### What is shared and what is copied
The shared code was measured by comparing function bodies across all 96 bundles, with whitespace removed.
- **The shell is shared source that evolves over time.** The page class exists in three versions, used by 54, 16 and 10 toys. Identical code across toys built on different days points to one workspace package, compiled into each bundle. Old toys keep the version they were built with.
- **Small pure WGSL helpers are shared unchanged.** `hash12` is identical in 59 of 59 toys, `toSrgb` in 54 of 58, and `agx` in 28 of 36. `neutral` is identical in 15 of 29, with a few variants.
- **Lighting functions are copied, then tuned per toy.** `studio()` has 18 different bodies in 20 toys. `ggx()` has 13 different bodies in 21 toys. Panel positions, tints, intensities and clamps change with each scene.
- **Library modules are shared by design.** `Fluid`, `Particles`, `Post`, `Renderer` and `Clock` are reserved types in the graph validator, so toys plug them in instead of rewriting them.
- **Toy code is one-off.** Scene classes, pass wiring, uniform layouts and render targets are written by hand per toy.
- **Conclusion:** he imports stable infrastructure and small helpers, and he copies and edits anything that defines the look of a scene.

### Scene description: a JSON graph checked by a validator
- Every toy embeds one document with this shape: `{version, output, nodes:[…], settings:{…}}`. It is the single source of truth for pass order, feature toggles and tuning values.
- **Library nodes** (reserved types) are chained through `input`, and `output` names the last node in the chain: `Fluid` (pointer stable-fluids) → `Particles` (capacity) → `Renderer` → `Post` (bloom, grade, grain, vignette, aberration). Example: [Nebula](https://webgpu.toys/nebula/).
- **The `Renderer` node** has a `program` name and named `stages` (`update`, `draw`, `render`, `layers`). Each stage lists operation nodes in PascalCase: `MoveCamera`, `CastShadows`, `AmbientOcclusion`, `TemporalResolve`, `Bloom`, `Composite`, and so on.
- **Fields an operation node can have:**
  - `after` may only reference earlier nodes, which gives a DAG checked when the graph loads.
  - `enabled` toggles the node. A required node cannot be hidden.
  - `Group` with `children` lets a set of nodes be toggled together.
  - `timeScale` and `clock` give each node its own time. Clocks chain through `input` and are checked for cycles.
- **Contract between JSON and code.** The code registers the exact set of operation names for each stage. Any unknown, missing, duplicate or repeated name throws an error. The frame then runs as a `switch` over the ordered list, or as a map of named closures.
- **What the graph does not do.** It sets order and on/off state only. It does not allocate resources, alias memory or insert barriers. Render targets and bind groups are hand-written per toy, and targets are recreated when the size changes.
- **Most common operation types** (number of toys): `Composite` 33, `MoveCamera` 22, `WriteUniforms` 17, `CastShadows` 14, `Clock` 13, `ResolveAndGrade` 10, `Fluid` 8, `AmbientOcclusion` 8, `TemporalResolve` 6, `Bloom` 6.

### How a new toy is structured
- The toy is one class that owns everything:
  - a `Float32Array` uniform block written with one `writeBuffer` per frame, with fixed float offsets (Meadow uses 48 floats in 12 `vec4f`)
  - all pipelines built in parallel with `createRenderPipelineAsync({layout:'auto'})`
  - shader variants made with pipeline-overridable `constants`
  - small helpers: a bind group from a list of resources, and a fullscreen `draw(3)` pass
- **Interaction state** lives in a small class (pointer, gust, press). It writes straight into the uniform floats.
- **Geometry is mostly procedural or analytic.**
  - [Meadow](https://webgpu.toys/meadow/): the terrain is an analytic height function evaluated on both CPU and GPU. It draws about 137k instanced triangle-strip blades with no vertex buffers. Its passes are fullscreen sky and sea, hills, grass, then mist, highlights, scatter and composite. It uses 4× MSAA with `storeOp:'discard'`.
  - [Garden](https://webgpu.toys/garden/): the pavilion and the rake are raymarched SDFs, and the gravel is a heightfield simulated in compute.
- **Compute** appears in about 60% of toys, for: fluids, cloth/soft bodies, ocean FFT, voxel-AO bakes and probe filtering. Examples: [Cave](https://webgpu.toys/cave/), [Rocks](https://webgpu.toys/rocks/).

### Assets
- **Own `.bin` mesh format** ([Saxifrage](https://webgpu.toys/saxifrage/), Cave, Garden):
  - a 32-byte header: `u32 vertexCount`, `u32 indexCount`, `f32 min[3]`, `f32 max[3]`
  - 16-byte vertices: `unorm16x4` position inside the bounding box, `snorm8x4` normal, `unorm16x2` UV
  - `u32` indices
  - The raw bytes are uploaded as they are. Per-instance size, rotation and texture layer are applied in the vertex shader.
- **Textures** are loaded with `createImageBitmap(…, {colorSpaceConversion:'none'})` and `copyExternalImageToTexture`, one `texture_2d_array` layer per asset.
  - Formats: `rgba8unorm-srgb` for colour, `rgba8unorm` for normal and surface.
  - The surface texture packs cavity/AO in R and roughness in G.
  - Mips are built with a render-pass downsample chain.
- **glTF is loaded only through small custom parsers.**
  - [Rocks](https://webgpu.toys/rocks/) reads `meshes[0]` from Poly Haven `_2k.gltf` files (diffuse/nor_gl/arm JPGs) and builds an LOD with the meshopt simplifier.
  - [Minidiscs](https://webgpu.toys/minidiscs/) parses GLB with `EXT_meshopt_compression` and quantized attributes, and looks up nodes by name. It ignores glTF materials: materials are procedural in WGSL, and labels are drawn with Canvas2D into a texture array.
- **No KTX2, Draco or Basis.** HDR environment maps appear in only a few toys. Minidiscs has its own RGBE parser and prefilters a 256² `rgba16float` cubemap with GGX importance sampling when it loads. It also ships a `luts.bin` file that holds the DFG and LTC tables in half floats.

### Lighting
- **Analytic studio IBL is the house style** (20 toys, for example [Inflated](https://webgpu.toys/inflated/)). `studio(origin, dir)` ray-intersects 5 to 7 rounded **softbox panels** (key strip, back strip, top scrim, side blades, low card) and sums their tinted output. The same function is sampled along the reflection vector for specular and along the normal for diffuse. A ground and sky gradient fills the rest. No texture is used.
- **BRDF:**
  - GGX + Smith + Schlick in 21 toys (shared `fn ggx`). Diffuse is Lambert, wrap or Oren-Nayar.
  - The analytic Karis DFG fit is used, or a LUT.
  - Minidiscs ports the full physical material: clearcoat, anisotropy, an LTC rect area light, multiple-scattering compensation, and screen-space transmission.
- **Shadows, chosen per toy:**
  - a single shadow map with hardware PCF or **PCSS**: a Vogel or spiral blocker search, then 12 PCF taps (Saxifrage, Garden)
  - **SDF raymarch** shadows
  - compute **heightfield** shadows
  - none, with baked AO only
- **Ambient terms:** hemisphere gradient × cavity AO, horizon-based **SSAO** from MSAA depth, a **voxel-AO bake** in compute (Cave: a 256×192×512 bit field, 20 rays per vertex), and relightable cube probes (Cave).
- **Atmosphere:** analytic height fog, 16-step jittered shadowed raymarch fog, and half-resolution volumetric beams.

### Post
- Targets are `rgba16float` (89 toys). Some toys use `rg11b10ufloat`.
- The bloom pyramid is prefilter → 5 downsample passes → 4 upsample passes (43 toys).
- TAA uses YCoCg neighbourhood clamping with Catmull-Rom history (6 toys with `TemporalResolve`).
- **Tonemap:** **AgX** (36 toys) or **Khronos PBR Neutral** (29 toys). The tonemap is followed by a manual `toSrgb`, saturation, contrast, vignette, grain, and a Bayer or triangular dither.

## Conclusion
- Bizarro has no engine. He has a copied **toy template** made of four parts:
  - the lifetime shell (page, GPU boot, pixel-budget loop, capture)
  - a strict **JSON graph** that fixes pass order, toggles, per-node time and all tuning values
  - a library of WGSL functions he reuses (studio softboxes, GGX, PCSS, AgX/Neutral, bloom, TAA, noise, fluids)
  - a compact mesh-and-texture-array asset path
  Each scene is hand-written against this kit in one class, and most content is analytic or procedural.
- **What the toolkit takes from this:** the template-plus-library split, the validated JSON graph, pixel-budget resolution, `?capture` frame stepping, analytic studio lighting, and the compact asset path. See [Toolkit architecture](2026-12-21_TOOLKIT_ARCHITECTURE.md).
- **What the toolkit must add for client work:** fallback tiers, adaptive quality, framework integration, DOM sync, compressed textures, error reporting and installation hardening. Bizarro's toys can stop at "WebGPU not supported"; client sites cannot.
