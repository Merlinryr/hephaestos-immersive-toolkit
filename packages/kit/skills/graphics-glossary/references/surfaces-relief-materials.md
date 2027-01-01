# Surfaces, Relief Mapping, Materials & Optics

## PBR (Physically Based Rendering)
- **Definition:** Shading framework grounded in energy conservation, reciprocity, and measured reflectance so materials behave coherently under any lighting.
- **Mechanics / Math:** Incoming radiance splits into diffuse (refracted + scattered) and specular (reflected). Total reflected energy never exceeds incoming (`kD = (1 - F) * (1 - metallic)`). **Metallic-roughness** parameterization: dielectrics use `F0 ≈ 0.04` (linear) and albedo for diffuse; conductors (metals) use `F0 = albedo` and zero diffuse. Always evaluate in **scene-referred linear space**.
- **Cost & Trade-offs:** Eliminates per-light artistic hacks and keeps assets portable across HDR environments. Requires linear textures and proper tone mapping.
- **WebGPU / Hephaestos hook:** Used across `template`, `studio`, `silpom`, `site`, and `opsis`.

## Microfacet BRDF (Cook-Torrance)
- **Definition:** Models rough surfaces as a statistical distribution of microscopic mirror facets: `f_spec = (D · G · F) / (4 · (N·L) · (N·V))`.
- **Mechanics / Math:**
  - **NDF (`D`) — Trowbridge-Reitz / GGX:** `D(h) = α² / (π · ((N·H)² · (α² - 1) + 1)²)`, with Disney remapping `α = roughness²` (clamp `α ≥ 0.002` to avoid NaN/infinity). Long tail produces realistic soft specular halos.
  - **Geometry / Visibility (`G`) — Smith GGX:** `G1(x) = x / (x·(1 - k) + k)` (`k = α/2` for IBL or `(rough+1)²/8` for direct lights), or **height-correlated Smith-GGX** combining `G / (4·N·L·N·V)` into one division.
  - **Fresnel (`F`) — Schlick:** `F(v, h) = F0 + (1 - F0) · (1 - V·H)^5`.
  - **Multi-scattering compensation (Kulla-Conty / Turquin):** Single-scattering GGX darkens rough metals; boost specular by `1 + F0 · (1 - E) / E` where `E` is directional albedo.
  - **Diffuse:** **Lambert** (`albedo / π`), **Oren-Nayar** (rough retro-reflective diffuse), **Burley / Disney** (grazing retro-reflection), or **wrapped diffuse** (`max(0, (N·L + w) / (1 + w))` for soft/foliage looks).
- **Cost & Trade-offs:** Analytic direct GGX costs ~25–40 ALU ops per light; clamp dots with `max(..., 1e-4)` against divide-by-zero NaNs.
- **WebGPU / Hephaestos hook:** Analytic GGX in `playground/experiments/silpom/shade.wgsl`; importance-sampled GGX in `template/shaders/ggx.wgsl`.

## IBL (Image-Based Lighting)
- **Definition:** Lighting a surface from a 360° HDR environment map (cubemap, equirectangular lat-long, or octahedral atlas) instead of discrete lights alone.
- **Mechanics / Math:**
  - **Split-sum approximation (Karis):** Separates `∫ L·f` into a **prefiltered radiance mip chain** (roughness → mip level) multiplied by a **2D BRDF integration LUT** indexed by `(N·V, roughness)`.
  - **Split-sum-free importance sampling:** Sample `N` **Hammersley** + GGX half-vectors directly against a cheap analytic studio/sky function, jittering `xi.x` per pixel with hash/blue noise.
  - **Spherical Harmonics (SH):** L2 uses 9 RGB coefficients (`Y_lm`) to capture low-frequency diffuse irradiance to ~1% error; pair with AO/bent normals since SH lacks local occlusion.
  - **Parallax-corrected local cubemap:** Intersect reflection ray with room box/sphere to correct hit position before cubemap lookup (`gpu-gems/references/materials-rendering.md` `[GG1-19]`).
- **Cost & Trade-offs:** Split-sum is fastest at runtime (2 texture reads); split-sum-free needs zero prebake/LUT and adapts live to moving softboxes (`template/shaders/ggx.wgsl`, 48 samples).
- **WebGPU / Hephaestos hook:** `template/shaders/ggx.wgsl` + `studio.wgsl`; equirectangular env formula in `shader-craft/references/sdf-light-gi.md`.

## Normal Maps, Tangent Space (TBN) & Slope Maps
- **Definition:** Storing surface tilt per texel to simulate micro-geometry without adding triangles.
- **Mechanics / Math:** **TBN** matrix transforms tangent-space normals `(nx, ny, nz)` into world space (use **MikkTSpace** vertex tangents for rigged/baked assets, or **cotangent frame** derived from `dpdx`/`dpdy` of position and UV when tangents are absent). **Slope maps** store partial derivatives `(∂h/∂u, ∂h/∂v)` in `rg16float`, which filter and mip **linearly** (unlike unit-length normal vectors, whose lengths shrink when averaged). Reconstruct `N = normalize(vec3f(-dhdu, -dhdv, 1.0))`.
- **Cost & Trade-offs:** Slope maps eliminate mipmap bias errors and allow clean algebraic height scaling; normal maps are standard for external glTF assets.
- **WebGPU / Hephaestos hook:** `silpom/relief.wgsl` bakes `rg16float` slope maps with hardware mipmaps via `generateMips`.

## Parallax, POM, Relief Mapping & Relaxed Cone Stepping
- **Definition:** Raymarching a 2D heightfield in texture space to fake deep 3D self-occlusion and parallax inside a flat surface.
- **Mechanics / Math:**
  - **Parallax mapping:** Single UV offset along tangent-space view ray proportional to `height`. Fails at grazing angles.
  - **Steep parallax:** Fixed-step linear march from height `1` down until `ray.z < height(uv)`. Banded slices.
  - **POM (Parallax Occlusion Mapping):** View-angle-adaptive linear march (fewer steps head-on, more at grazing) followed by **one secant linear interpolation** between the last above-surface and first below-surface sample. Supports heightfield self-shadow marching.
  - **Relief mapping:** Linear march + 5–8 **binary bisection** steps for exact root convergence on sharp cracks/brick walls.
  - **Relaxed cone stepping (`[GG3-18]`):** Precompute per-texel empty-space cone ratios (`radius / height`) so rays skip straight over valleys without overshooting, followed by short binary refinement.
- **Cost & Trade-offs:** Stunning stone/brick/panel depth on simple meshes, but flat-tangent POM cannot carve outer object silhouettes. Watch texture-read cache coherence and cap steps on mobile.
- **WebGPU / Hephaestos hook:** Baseline comparison in `playground/experiments/silpom/march.wgsl`.

## SilPOM (Silhouette Parallax Occlusion Mapping)
- **Definition:** Extends POM to **curved silhouettes**: rays march through curved world-space shell coordinates and discard pixels that miss all relief, genuinely carving the object's outline.
- **Mechanics / Math:** Replace flat tangent UVs with exact analytic **curved surface charts** (sphere chart halving longitude repeats near poles past ±60°; arc-length rounded-box chart wrapping continuously across edges). Accelerate marching with a **3×3-dilated Max-Mipmap Peak Pyramid** (`r16float`): each mip stores the conservative maximum height of its neighborhood (computed from the *quantized* base height so peaks never under-bound samples), letting rays leap empty cells and refine hits with binary bisection. Shadows march the coarsened peak pyramid.
- **Cost & Trade-offs:** True curved silhouettes on low-poly bounding shells (spheres, walls, rounded boxes) with far fewer triangles than displacement; higher per-pixel raymarch cost than flat POM, mitigated via peak pyramid skipping and dynamic resolution while moving.
- **WebGPU / Hephaestos hook:** Implemented and verified against a `?reference` brute-force march in `playground/experiments/silpom/`.

## Displacement Mapping & Tessellation
- **Definition:** Physically displacing mesh vertices along normals using a heightfield (static high-poly or adaptive GPU subdivision).
- **Mechanics / Math:** Core WebGPU lacks hardware hull/domain tessellation stages; use compute shaders generating displaced vertex/index buffers, pre-subdivided meshes, or meshlet LOD. Recompute normals analytically or from slope map.
- **Cost & Trade-offs:** True shadow/silhouette accuracy; high vertex/memory cost compared to SilPOM on simple shells.

## Thin-Film Interference (Iridescence)
- **Definition:** Rainbow color shifts caused by constructive/destructive wave interference between light reflected off the front and back surfaces of a microscopic dielectric film (soap bubbles, oil slicks, coated optics).
- **Mechanics / Math:** Optical path difference `Δ = 2 · n_film · d · cos(θ_t)` (plus `λ/2` phase flip at low→high IOR boundaries). Integrate spectral reflectance against **CIE 1931 color-matching functions** (e.g. Wyman-Sloan-Shirley fit) into a 2D LUT over `(thickness, cosθ)`.
- **Cost & Trade-offs:** 1 texture lookup per pixel once baked into a tiny LUT (384×96 `rgba8unorm`).
- **WebGPU / Hephaestos hook:** `hephaestos-core/wgsl/film` (`filmTable`, `filmLookup`), showcased in `playground/experiments/veil/`.

## Refraction, Snell's Law, TIR, Dispersion & Beer-Lambert Absorption
- **Definition:** Light bending, trapping, splitting by wavelength, and attenuating inside transmissive media (glass, water, crystals).
- **Mechanics / Math:** **Snell's law**: `n1·sin(θ1) = n2·sin(θ2)` (`η = n1 / n2`). **TIR (Total Internal Reflection)** triggers when `sin²(θ2) > 1` (exiting dense medium past critical angle), sending 100% energy to reflection. **Chromatic dispersion** varies IOR `η(λ)` slightly per RGB channel (Cauchy/Abbe model). **Beer-Lambert absorption**: transmitted light scales by `exp(-σ_a · distance)` per channel — gives thick gemstones and water rich deep hues.
- **Cost & Trade-offs:** Single-bounce screen-space refraction offsets a scene-color copy (mask foreground leaks!). Multi-bounce convex crystal tracing (`opsis`, up to 5 bounces + TIR) delivers physical sparkle without triangles.
- **WebGPU / Hephaestos hook:** `opsis/ruby.wgsl` (5-bounce TIR + Beer-Lambert ruby); `veil/membrane.wgsl` (Snell + RGB dispersion).

## SSS (Subsurface Scattering), Clearcoat, Anisotropy, Sheen, Diffraction & Blackbody
- **SSS:** Light enters translucent tissue/wax/leaves, scatters internally, and exits nearby. Production: separable 6-Gaussian diffusion profile (`[GG3-14]`); fast real-time: wrap diffuse + backlight thickness `pow(saturate(dot(V, -L)), p) * thickness`.
- **Clearcoat:** Second dielectric GGX specular lobe (`F0 ≈ 0.04`, low roughness) layered atop base material (car paint, lacquer), darkening underlying diffuse by Fresnel.
- **Anisotropic BRDF:** Stretches microfacet roughness separately along tangent/bitangent (`α_x ≠ α_y`) for brushed metal, silk, and hair (Marschner / Kajiya-Kay).
- **Sheen / Velvet:** Microfiber grazing back-scatter lobe (Charlie/Estevez-Kulla NDF) for cloth and moss.
- **Diffraction Gratings:** Rainbow orders `λ = d·|dot(H, T)| / n` (`[GG1-8]`), plus ridge/edge shimmer on faceted crystals.
- **Blackbody Radiation (Planck):** Thermal glow spectrum `B(λ, T) ∝ λ^-5 / (exp(hc / λkT) - 1)`; sample at 3 RGB wavelengths (610/550/465 nm) for physically believable heated steel/fire (`site/shaders/ring.wgsl`).

## NPR / Stylized Shading
- **Definition:** Non-photorealistic rendering trading physical realism for illustration, paint, or ink aesthetics.
- **Mechanics / Math:** **Cel/toon ramps** quantize `N·L` through a 1D LUT (`soft = 0` hard bands, `soft = 1` smooth). **Ink outlines** detect inverse-depth Laplacian (`d²z`) or normal discontinuities in screen space, masking thin geometry via `alpha = 0`. **Anisotropic Kuwahara filter** (Kyprianidis et al. 2010) aligns 8 overlapping sector kernels to the local image structure tensor, picking/blending the lowest-variance sector for oil-paint brush strokes. **Painted surfaces / bevel wear** combine washed color noise, pit flecks, directional cover (moss/snow), and edge curvature highlights. **Hatching** blends tonal stroke textures weighted by luminance.
- **Cost & Trade-offs:** Outlines and ramps are cheap; Kuwahara (81 taps/px) is heavy — put it in `degrade` and run in HDR-compressed space to avoid ringing.
- **WebGPU / Hephaestos hook:** `hephaestos-core/stylized/{light,surface,outline,brush}`, demonstrated in `playground/experiments/styles/`.
