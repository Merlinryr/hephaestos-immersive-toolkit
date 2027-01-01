# Lighting, Shadows, AO, GI & Volumetrics

## Shadow Mapping Fundamentals
- **Definition:** Render scene depth from the light's viewpoint into a depth texture (`r32float` or `depth32float`), then compare each camera fragment's light-space depth against the stored occluder depth.
- **Mechanics / Math:** Artifacts: **shadow acne** (self-shadowing striping from quantized depth precision) and **peter-panning** (detached shadows from excessive bias). Fix with **slope-scaled bias** (`bias * tan(acos(N·L))`) and **normal-offset bias** (shift lookup position along world `N` before projection) in world units. For moving directional cameras, apply **texel snapping** (round light-space camera target to whole shadow texels) to kill shimmering edges.
- **Cost & Trade-offs:** Memory + one extra geometry pass per shadow-casting light; off-screen casters still cast and must not be camera-frustum culled.
- **WebGPU / Hephaestos hook:** `hephaestos-core/passes/shadow` (`createShadowMap`, `snapOrthoLightMatrix`).

## Shadow Filtering & Cascades
- **PCF (Percentage-Closer Filtering):** Filter the binary **comparison results** (`textureSampleCompare`), never the raw depths. Sample with a rotated **Vogel / Poisson disk** jittered per pixel (blue noise/IGN) to turn banding into fine noise.
- **PCSS (Percentage-Closer Soft Shadows):** Contact-hardening soft shadows in 3 steps: (1) blocker search for average occluder depth `d_b`, (2) estimate penumbra width `w = lightSize * (d_r - d_b) / d_b`, (3) run PCF with radius `w`.
- **VSM / EVSM / MSM (Variance / Exponential / Moment Shadow Maps):** Store depth moments `(d, d²)` (or exponential warps / 4 moments) so the map itself can be **linearly filtered and mipmapped**. Compute upper visibility bound via **Chebyshev's inequality** (`σ² / (σ² + (t - μ)²)`). Clamp minimum variance and `smoothstep`/`linstep` to curb **light bleeding** between overlapping casters.
- **CSM / PSSM (Cascaded / Parallel-Split Shadow Maps):** Split the view frustum into ~3–4 depth slices using the practical scheme `z_i = λ·near·(far/near)^(i/N) + (1-λ)·(near + (far-near)·i/N)` (`λ ≈ 0.5`). Render each slice with a tight texel-snapped crop matrix; blend across split seams.
- **WebGPU / Hephaestos hook:** `shadowPcf` and `shadowPcss` exported from `hephaestos-core/passes/shadow`.

## Ambient Occlusion (AO)
- **Definition:** Estimates local hemisphere self-occlusion of diffuse ambient light in creases, cracks, and contact zones.
- **Mechanics / Math:**
  - **Baked AO & Bent Normals:** Raycast offline/at bake time; **bent normal** points toward the average unoccluded sky direction, sharpening specular/IBL occlusion.
  - **SSAO:** Compare randomly distributed sphere/hemisphere samples around reconstructed view-space `P` against the depth buffer (fast, halo-prone).
  - **HBAO (Horizon-Based AO):** March radial screen directions to find maximum horizon elevation angle `sin(h) - sin(t)` — accurate crevice grounding, zero arbitrary distance cutoff artifacts.
  - **GTAO (Ground-Truth AO):** Integrates cosine-weighted visibility across paired horizon angles per slice, closely matching ray-traced diffuse AO (add multi-bounce albedo fit `a + b*ao²`).
  - **SDF AO:** 4–5 geometric steps along `N`, comparing `h - map(p + N*h)` (`template/shaders/scene.wgsl`).
- **Cost & Trade-offs:** Run screen-space AO at half/full res with bilateral/depth-aware blur and temporal accumulation.
- **WebGPU / Hephaestos hook:** `hephaestos-core/passes/ao` (`createAo`, 14-tap depth-reconstructed AO with optional tint); baked 8-direction × 7-step HBAO in `silpom/relief.wgsl`.

## Global Illumination (GI)
- **Definition:** Simulates indirect multi-bounce light transport (color bleeding, sky bounce, soft occluded fills).
- **Mechanics / Math:**
  - **Irradiance Probes & SH Volumes:** Store L2 spherical harmonics irradiance on a 3D grid; trilinearly interpolate per pixel.
  - **DDGI (Dynamic Diffuse GI):** Grid of octahedral irradiance + Chebyshev depth/distance probes updated per frame via ray casting to eliminate light leaks through walls.
  - **SSGI (Screen-Space GI):** March depth buffer in screen space for near-field bounce; fails for off-screen emitters.
  - **Voxel Cone Tracing (VCT):** Voxelize direct lighting into a 3D mipmapped radiance volume; trace wide cones for diffuse and narrow cones for glossy reflections.
  - **Radiance Cascades (2D/3D):** Exploits the **penumbra hypothesis** (high spatial / low angular res near surfaces; low spatial / high angular res far away). Each cascade doubles spacing and quadruples rays/interval length; merge top-down with bilinear weights. Fixed, noise-free cost independent of light count.
  - **Path Tracing / MIS / Russian Roulette / ReSTIR:** Monte Carlo integration of the rendering equation; **MIS (Multiple Importance Sampling)** balances BRDF and light PDFs (power heuristic); **Russian Roulette** probabilistically terminates dim paths unbiasedly; **ReSTIR** (Reservoir-based Spatiotemporal Importance Resampling) reuses good light samples across neighbors and frames via weighted reservoir sampling.
- **Cost & Trade-offs:** Pick the cheapest level that sells the shot: SH + AO for hero scenes, Radiance Cascades for 2D/emissive-heavy scenes, probes/DDGI for indoor walkthroughs.
- **WebGPU / Hephaestos hook:** Reference notes in `shader-craft/references/sdf-light-gi.md` and `gpu-gems/references/image-post.md`.

## Shading Architectures
- **Forward:** Shade every object per pixel against active lights (`O(fragments × lights)`). Simplest, supports MSAA and transparency natively. Best for WebGPU scenes with few lights or procedural shaders.
- **Forward+ (Tiled / Clustered Light Culling):** Depth prepass → compute shader bins lights into 2D screen tiles (or 3D **clustered** frustum slices — better for depth discontinuities) → single forward shade pass loops only over the tile's light list. Keeps MSAA and material flexibility.
- **Deferred Shading (G-Buffer):** Pass 1 writes thin material properties (albedo, normal encoded in 2 oct channels, rough/metal, depth — reconstruct position from depth). Pass 2 shades lights over screen quads/volumes. Decouples lighting from geometry overdraw, but complicates transparency (drawn forward) and increases VRAM/bandwidth.
- **Visibility Buffer (VisBuffer):** Pass 1 writes only `(instanceID, triangleID)` (64-bit/32-bit); pass 2 fetches vertices, interpolates barycentrics + analytical derivatives, and shades materials in compute. Tiny memory bandwidth, ideal for dense meshlet scenes.
- **Z-Prepass / Early-Z:** Render depth first (`writeMask: 0` on color, or depth-only pipeline), then shade with `depthCompare: "equal"`. Eliminates wasted fragment shading on occluded geometry and overlapping volumetric sheets.
- **WebGPU / Hephaestos hook:** `ground-fog` uses a nearest-layer depth prepass (`writeMask: 0` + `depthCompare: "equal"`) to march overlapping fog only once per pixel.

## Volumetrics & Participating Media
- **Definition:** Light scattering and absorption through fog, smoke, clouds, dust, or ember volumes.
- **Mechanics / Math:**
  - **Radiative transfer coefficients:** Absorption `σ_a`, scattering `σ_s`, extinction `σ_t = σ_a + σ_s`.
  - **Beer-Lambert transmittance:** `T(d) = exp(-σ_t · d)`. **Beer-Powder** (`T * (1 - exp(-2·σ_t·d))`, Schneider) darkens thin outer cloud edges facing the sun for fluffy cumulus depth.
  - **Analytical single-step integration:** Avoid blowing up scattering at high density by integrating constant-step emission/in-scattering analytically: `S_int = S · (1 - exp(-σ_t · Δt)) / σ_t`.
  - **Phase functions** (probability of scattering by angle `θ`, `μ = dot(viewDir, lightDir)`):
    - *Isotropic:* `1 / (4π)`.
    - *Rayleigh* (air molecules, blue sky): `3 / (16π) · (1 + μ²)`.
    - *Mie* (aerosols/clouds/haze): strong forward lobe.
    - **Henyey-Greenstein (HG):** `(1 - g²) / (4π · (1 + g² - 2gμ)^(3/2))`, asymmetry `g ∈ (-1, 1)` (`g ≈ 0.6–0.85` forward glow). **Dual-lobe HG** blends forward + slight back-scatter lobes. **Schlick phase** is a cheap division approximation.
  - **Raymarching tips:** Jitter ray start per pixel with blue noise / IGN, step quadratically near camera, terminate early when `T < 0.01`, run at ¼–½ res with depth-aware upsampling.
  - **God rays (crepuscular shafts):** Shadow-sampled radial screen-space blur or shadowed volumetric raymarch along view rays.
  - **Height / Exponential fog:** Analytic integral of density `d0 · exp(-k·y)` along a segment needs zero raymarching.
  - **Atmospheric scattering (Nishita / Bruneton / Hillaire):** Precompute transmittance, multi-scattering, and sky-view LUTs for physically accurate sunrise-to-zenith skies.
  - **Froxels:** Camera-aligned 3D frustum-voxel grid (e.g. 160×90×64) accumulating media density, scattering, and transmittance per frame in compute for unified multi-light fog.
  - **Soft particles:** Fade sprite alpha near solid intersections using `saturate(k * (sceneZ - particleZ))` from the depth buffer.
- **WebGPU / Hephaestos hook:** `hephaestos-core/passes/fog` (`createFog`: `analytic` or `volumetric`). Custom MSAA volumetric fog in `ground-fog/fog.wgsl`, cloudscape raymarch in `veil/sky.wgsl`, internal crystal ember volume in `opsis/ruby.wgsl`.
