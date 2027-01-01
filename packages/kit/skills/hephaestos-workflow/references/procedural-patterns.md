# Procedural Generation & GPU Baking Patterns

Hephaestos experiments ship zero external image or `.glb` assets. Every surface, sky, plant, stone, and particle field is synthesized from code and shaders.

## 1. Startup GPU Baking

Move expensive multi-tap or high-resolution synthesis out of the per-frame loop into a one-shot (or dirty-triggered) bake pass:

- **Procedural 4K material + max-mipmap pyramid** (`silpom/bake.ts`):
  1. Render `stones.wgsl` into raw `r32float` height + `rgba8unorm-srgb` albedo (4096²).
  2. Derive `r16float` height, `rg16float` slope normals, and `r8unorm` HBAO (`relief.wgsl`).
  3. Build a 9-level `r16float` 3×3-dilated **max-mipmap peak pyramid** from the *quantized 16-bit height* (so a peak bound is never below the height the raymarcher samples).
  4. Generate hardware-filtered mips via `generateMips(device, tex)` from `hephaestos-core/assets/texture` on slope, albedo, and AO.
  5. Re-run `render()` lazily when `JSON.stringify(material)` changes.
- **Device-scaled surface bake** (`opsis/bake.ts`): bake a tiled `rgba8unorm` roughness/scratch/crack/dust map at 4096² on desktop and 2048² on coarse-pointer mobile, generate mips with `generateMips`, and create a shared 256² noise texture via `createNoiseTexture(device, encoder)` from `hephaestos-core/wgsl/noise-texture`.
- **One-shot environment & multi-plate wind impostors** (`veil/landscape.ts`):
  - Render an expensive 44-step volumetric cloudscape + foothills raymarch once into an overscanned HDR plate (e.g. 2560×1344) so reflections and handheld parallax can sample it safely.
  - Render complex static vegetation (procedural oak) with 4× MSAA into three premultiplied-alpha depth-separated plates: behind-foliage, wood, and depth-occluded front canopy. Composite them back-to-front with subtle wind offsets (behind foliage fills gaps when front leaves shift).
  - Destroy temporary vertex/index buffers, shadow maps, and MSAA targets after `await device.queue.onSubmittedWorkDone()`.
- **Compute geometry generation** (`particle-field/simulation.ts`, `earth.wgsl`): run a one-shot compute pass (e.g. scanline-rasterizing coastline polygons across 4096 latitude parallels and rejection-sampling 147,456 continental points with ridged relief into a storage buffer), then destroy scratch buffers.
- **CPU/GPU LUTs**:
  - `filmTable({ film, medium, maxThickness, width, height })` from `hephaestos-core/wgsl/film`: thin-film interference RGB LUT updated only when `filmIndex` or `medium` changes.
  - `createRamp(device, stops, soft)` from `hephaestos-core/stylized/light`: 1D cel/gradient toon ramp.

## 2. Vertex-Bufferless GPU Geometry

Skip vertex buffers entirely when geometry is regular, parametric, or heavily instanced. Generate positions and normals in the vertex shader from `@builtin(vertex_index)`, `@builtin(instance_index)`, and `hashPcg`:

- **Parametric lathe** (`ground-fog/scene.wgsl`): one 17-strip lathe driven by a storage array of `Body` structs emits boxes, columns, capsules, and lamps from one shader.
- **Subdivided rounded solids** (`styles/garden.wgsl`): deform a cube grid concentrating half its vertices on rounded corners, instanced from a compact per-instance storage buffer (48 bytes/instance).
- **2-LOD frustum-fitted grass blades** (`veil/field.ts`, `meadow.wgsl`; `styles/garden.wgsl`):
  - Sort/place instances from near to far; widen placement span with distance so blades fill the frustum without wasted off-screen instances.
  - Use 12-vertex `triangle-strip` blades for the near ~41% and 6-vertex strips for the far rest.
  - Bend along a circular arc using a short Taylor series for `sin(a) / a` so blade length stays constant in strong gusts.
  - Enforce a minimum pixel half-width `max(halfWidth, pixel * 0.84 * (1.0 - t))` to stop subpixel shimmer, and mark varyings `@interpolate(perspective, centroid)` when using MSAA.
- **Stateless analytical sprites** (`veil/pollen.wgsl`): compute mote position, drift, and lifecycle directly from `instance_index` and `time` — zero storage buffer. Expand radius by CoC and scale intensity inversely with area to conserve energy.
- **Instanced bokeh + lattice links** (`particle-field/grain.wgsl`): draw both point sprites and dynamic connecting quads in a single `draw(4, count + linkCount)` call by branching on `instance_index`.

## 3. CPU Procedural Quantized Meshes (`BinMesh`)

For organic silhouettes (wildflowers, branching trees, twisted architectural rings) where per-vertex authoring beats shader math:

1. Build `positions`, `uvs`, and `indices` in pure TypeScript under `utils/` (e.g. phyllotaxis golden-angle spirals `2.39996323`, recursive branches, Hermite-eased twisted sweeps).
2. Compute smooth normals and pack with `smoothNormals` + `encodeBinMesh` from `hephaestos-core/assets` (16 bytes/vertex, 32-byte header).
3. Upload with `uploadBinMesh(device, bin, label)` and register `vertexBuffer.destroy()` / `indexBuffer.destroy()` with `own(...)`.
4. Bind `BIN_VERTEX_LAYOUT` and unpack in WGSL with `unpackBinPosition(pos, min, max)`.
5. Keep the pure shape math free of WebGPU globals so build scripts or Tier C SVG fallbacks can reuse it verbatim (as in `site/ring.ts` → `site/scripts/logo.mjs`).

## 4. Coherent Scene-Wide Fields & Compute Simulations

- **Shared wind field** (`hephaestos-core/wgsl/wind`): accumulate `travel[i] = (travel[i] + dir[i] * speed * dt) % WIND_PERIOD` so speed changes never cause phase jumps. Read `windGust` / `windClouds` in grass, flowers, trees, and particles so one gust sweeps the entire scene.
- **Kit 2D fluid (`createFluid`)** for surface interaction:
  - *Direct push* (`styles`): raycast pointer onto ground plane, splat velocity, sample `velocityView` inside vertex shaders to bend grass.
  - *Self-healing UV displacement* (`veil`): write pointer velocity into the fluid dye channel; flow advects it and `dyeDissipation` returns it to zero. Subtract `dye` from sampling UV before noise evaluation.
- **Custom compute Navier-Stokes solvers**:
  - *2D staggered-face fluid* (`ground-fog/fluid.ts`, `fluid.wgsl`): semi-Lagrangian advection, vorticity confinement, solid obstacle mask, player impulse divergence, 32-iteration **screened Poisson Jacobi** solve (keeps ripples local instead of ringing forever), Helmholtz projection, height transport, and Lagrangian texture-coordinate advection with refill decay.
  - *3D Eulerian fluid* (`particle-field/simulation.ts`, `fluid.wgsl`): 64×36×40 `rgba16float` 3D textures (advect + curl/swirl jet → divergence → 20-iteration Jacobi pressure → gradient projection with boundary decay).
- **Compute particle advection & morphing** (`particle-field/field.wgsl`): dispatch `workgroups(count, 64)` reading fluid velocity, damping motion, morphing smoothly along vortex strands between two target states, and culling occluded/backface instances early.
- **Kit 2D curl-noise particles** (`createParticles`): screen-space embers/sparks when full 3D sim is unnecessary.
