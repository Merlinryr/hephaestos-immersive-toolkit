# Procedural Noise, Sampling, Fluids & GPU Compute

## Hashing & Low-Discrepancy Sampling
- **PCG Hash (`hashPcg`):** Fast, high-quality integer bit-mixer (`u32 -> u32`) with zero trig precision issues across GPUs/mobile. Prefer over `fract(sin(dot(...)))` hashes (`hephaestos-core/wgsl` `hash`).
- **Blue Noise:** Spatially distributed random pattern lacking low-frequency clumps; turns low-sample jitter (soft shadows, volumetrics, dithering) into visually pleasing fine grain. Animate temporally with golden-ratio shift `fract(blue + φ·frame)`.
- **Interleaved Gradient Noise (IGN, Jimenez):** 3-instruction procedural blue-noise-like screen dither: `fract(52.9829189 * fract(dot(px, vec2f(0.06711056, 0.00583715))))`. Great per-pixel raymarch start jitter.
- **Low-Discrepancy Sequences (LDS):** Fill `[0,1)^d` evenly without clumping:
  - **Halton (2, 3):** Radical inverse in bases 2 and 3 — standard TAA subpixel jitter (`halton23` in `passes/taa`).
  - **Hammersley:** `(i/N, radicalInverse2(i))` — fixed-count IBL importance sampling (`template/shaders/ggx.wgsl`).
  - **Sobol:** Power-of-2 progressive LDS used in path tracers.
  - **R2 (Plastic Constant, Martin Roberts):** Additive recurrence `fract(p0 + i · vec2f(0.7548777, 0.5698403))` — progressive 2D temporal supersampling (`silpom/silpom.ts`).
  - **Vogel / Golden-Angle Disk:** `r = sqrt((i + 0.5) / N)`, `θ = i · 2.39996323` (`π(3-√5)`) — even circular taps for PCF, bokeh, and disc blur (`lens` in `hephaestos-core/wgsl`).

## Noise Families
- **Value Noise:** Bilinear/trilinear interpolation of hashed lattice scalars using smoothstep `f*f*(3-2f)` (or quintic). Cheap, slightly blocky on derivatives.
- **Gradient / Perlin Noise:** Interpolates dot products between cell-corner pseudo-random unit gradients and corner offsets; **quintic fade** `6t⁵ - 15t⁴ + 10t³` ensures C² continuous normals/derivatives (`[GG1-5]`).
- **Simplex Noise:** Evaluates on a simplicial grid (triangles/tetrahedra) instead of squares/cubes: `O(d+1)` taps vs `2^d`, fewer axis-aligned artifacts in 3D/4D.
- **Worley / Voronoi Cellular Noise:** Distance to randomly jittered feature points across neighbor cells (`3^d` taps — avoid raw 3D+ Worley in tight loops). **F1** = nearest distance (cells, cobblestones, caustics); **F2 - F1** = cell border ridge distance (cracks, bark plates, stained glass).
- **Periodic / Tileable Noise:** Wrap lattice integer coordinates modulo `period` before hashing so textures tile seamlessly (`silpom/stones.wgsl`, `opsis/bake.wgsl`).
- **Dot / Gyroid Noise:** Trigonometric wave field `dot(sin(p), cos(p.yzx))` requiring zero hash lookups — ideal for cheap volumetric/cloud distortion.
- **fBm (Fractal Brownian Motion):** Weighted octave sum scaling frequency by lacunarity (~2.0) and amplitude by persistence (~0.5). Rotate 2D octaves (`mat2(1.6,1.2,-1.2,1.6)`) to hide grid axes (skip rotation for seamless tiling).
- **Turbulence & Ridged Multifractal:** Turbulence sums `abs(n)` (billowy/fire); **ridged** sums `1 - abs(n)` squared (sharp mountain ridges, lightning, continent relief).
- **Domain Warping:** Feed noise back into the sample coordinate: `f(p + k·f(p))` (multi-level warp creates marble, clouds, swirling magma).
- **Curl Noise:** Incompressible, **divergence-free** vector field derived as `∇ × ψ` (2D: `(∂ψ/∂y, -∂ψ/∂x)`). Guarantees particles flow smoothly in vortices without clumping into sinks.
- **Texture-Backed Noise (`wgsl/noise-texture`):** Bake a 256² dual-channel shifted hash texture once (`createNoiseTexture`) and sample 2D/3D hardware-bilinear noise in 1–2 taps instead of ALU lattice hashes.

## Procedural Anti-Aliasing & Tiling
- **Texture Bombing & Stochastic Tiling:** Offset/rotate random tile cells or sample random hex/triangle patches blended with variance-preserving weights, passing explicit `textureSampleGrad` derivatives so mips stay intact (`[GG1-20]`).
- **Wang Tiles:** Small tile set with edge-color matching rules producing infinite non-repeating textures without seams (`[GG2-12]`).
- **Distance-Blended Fractal Texturing:** Crossfade two log-spaced UV scales by distance to defeat both far tiling and near blur.
- **Analytic Derivative AA:** Filter procedural step/grid/stripe transitions across `fwidth(d)` (or L2 `length(vec2f(dpdx(d), dpdy(d)))`) instead of hard `step()` thresholds (`ground-fog/scene.wgsl`).

## GPU Fluid Simulation
- **Incompressible Navier-Stokes (Eulerian Grid):** Advances velocity `u` subject to `∇·u = 0` via operator splitting across ping-pong targets/textures (`[GG1-38]`, `[GG3-30]`):
  1. **Advection:** Trace backward `x_prev = x - u·dt` (**semi-Lagrangian**, unconditionally stable, diffusive). **MacCormack / BFECC** adds a backward-forward correction step clamped to neighbor min/max to keep sharp swirls.
  2. **External forces & vorticity confinement:** Add pointer impulses/buoyancy; compute curl `ω = ∇×u` and add restoring force along `∇|ω|` to revive lost numerical dissipation.
  3. **Divergence:** `div = (u_R - u_L + u_T - u_B) / 2`.
  4. **Pressure Poisson solve:** Iteratively solve `∇²p = div` via **Jacobi** (20–40 ping-pong iterations) or **multigrid** (fast convergence across wide grids). **Screened Poisson** (`(∇² - λ)p = div`) damps long-range pressure waves so ripples die locally (`ground-fog/fluid.wgsl`).
  5. **Helmholtz-Hodge projection:** Subtract pressure gradient `u -= ∇p` to enforce incompressibility.
- **Staggered MAC Grid:** Store `u_x` on vertical faces and `u_y` on horizontal faces instead of cell centers — eliminates checkerboard pressure oscillations.
- **Dye / Lagrangian UV Advection:** Advect a dye texture (or UV displacement offset `yz` decaying toward zero) through the solved velocity field to warp grass, smoke, or membranes (`veil/folds.wgsl`, `ground-fog/fluid.wgsl`).
- **SPH (Smoothed Particle Hydrodynamics):** Lagrangian particle fluid computing density/pressure from kernel-weighted spatial-grid neighbors; good for splashing droplets/free surfaces.
- **LBM (Lattice Boltzmann Method):** Mesoscopic grid streaming/collision on discrete velocity sets (e.g. D2Q9 / D3Q19); trivial GPU parallelism, high memory per cell.
- **WebGPU / Hephaestos hook:** `hephaestos-core/sim/fluid` (`createFluid`, 2D pointer fluid); custom 2D staggered screened-Poisson solver in `ground-fog/`; custom 3D `rgba16float` solver in `particle-field/`.

## GPU Particles & Compute Primitives
- **Particle Buffers:** Ping-pong `storage` buffers or single read-write buffer updated by `@compute @workgroup_size(64)`. Combine with alive-list **stream compaction** + indirect draw when spawn/death churn varies heavily.
- **Parallel Reduction:** Tree-fold `N` elements in `var<workgroup>` shared memory (halving stride each `workgroupBarrier()`) to compute sums, mins, maxes, or luminances.
- **Blelloch Prefix Sum (Scan):** Work-efficient `O(N)` exclusive/inclusive running sum in 2 phases (up-sweep reduce + down-sweep distribute) with bank-conflict padding (`[GG3-39]`). Foundational primitive for compaction, histograms, SATs, and spatial grids.
- **Stream Compaction:** Map predicate (`alive ? 1 : 0`) → exclusive scan → scatter surviving elements densely to output offset. Eliminates warp divergence on inactive elements.
- **GPU Radix Sort & Bitonic Sort:** **Bitonic sort** uses fixed compare-swap networks (great for small power-of-2 lists in shared memory). **Radix sort** (multi-pass counting + scan per 4–8 bits) sorts millions of 32-bit Morton codes or depth keys in `O(N)` passes.
- **WebGPU Compute Execution Model:** Threads run in **workgroups** (`@workgroup_size(x, y, z)`) divided into hardware **subgroups/warps** (32–64 lanes) executing in lockstep. **Divergence** inside a subgroup runs both branches sequentially. **Coalesced memory access** reads contiguous addresses across adjacent lanes to maximize cache lines. **`var<workgroup>`** shared memory is fast on-chip SRAM; pad strides (e.g. `+1`) to avoid **bank conflicts**; synchronize with `workgroupBarrier()`. Use **atomics** (`atomicAdd`, `atomicMax`) carefully to avoid contention hotspots.
