# Material & Look Recipes

Reference recipes proven in Hephaestos experiments. Copy and tune look-defining shaders locally; keep kit passes neutral.

## 1. Studio SDF + Split-Sum-Free GGX IBL (`template`, `studio`, `site`)
- **Geometry**: SDF scene (`sdRoundBox` + ground plane) sphere-traced in ≤96 steps; 4-tap tetrahedral finite-difference normals; 24-step SDF soft penumbra shadows; 4-tap SDF AO; exponential distance fog.
- **Lighting**: 48-sample Hammersley GGX importance sampling directly against procedural softbox `studio(dir, rough)` — no cubemap or split-sum BRDF LUT required. Jitter `xi.x = fract(xi.x + hash12(frag.xy))` per pixel to turn banding into soft grain.
- **Tone map**: WGSL `override TONEMAP` selecting `agxToneMapLinear` (0) or `pbrNeutralToneMap` (1).

## 2. Curved-Shell Relief & Analytic PBR (`silpom`)
- **Charts**: analytic sphere chart (halving longitude repeat near poles past ±60°) and arc-length rounded-box chart (continuous across edges).
- **Acceleration**: SilPOM marches a world-space curved ray using a **3×3-dilated `r16float` max-mipmap peak pyramid** for conservative empty-space skipping + 5-step binary bisection root refinement. Beats flat tangent-space POM by cutting real curved silhouettes.
- **Shading**: analytic Trowbridge-Reitz GGX + Schlick-GGX geometry + Schlick Fresnel + Lambert diffuse + hemisphere ambient + rim light. Area-light disk-jittered self-shadowing marches the coarsened peak pyramid and converges over 64 R2-jittered temporal frames.

## 3. Optical Crystal / Multi-Bounce Refraction (`opsis`)
- **Geometry**: analytical convex polyhedron defined by mirrored octant ray-plane slabs (`planes` uniform buffer); zero triangle rasterization.
- **Normals**: smooth bevel blending weighted by distance to each plane with pixel-footprint anti-aliased minimum bevel width, plus subtle procedural ripple/scratch/crack tilt from baked 4K/2K surface map.
- **Optics**: up to 5 internal refraction/Total Internal Reflection (TIR) bounces (`IOR = 1.77`), Schlick Fresnel, Beer-Lambert RGB absorption `exp(-sigma * dt)`, internal volumetric furnace/ember raymarching with analytical `(1 - exp(-sigma * dt)) / sigma` emission integration, and closest-point-to-ray spark glints.
- **Post**: `createBloom({ format: hdr, composite: false })`, hue-preserving AgX mix, then HDR FXAA wrapped in reversible tone compression so bright speculars do not halo.

## 4. Thin-Film Iridescence & Optical Depth (`veil`)
- **Film**: `filmTable` + `filmLookup` (`hephaestos-core/wgsl/film`) precomputes CIE 1931 spectral reflectance over `(thickness, cosTheta)`.
- **Surface**: half-res height/thickness/coverage pass storing split-f16 height for clean bilinear finite-difference normals.
- **Optics**: Snell refraction of the meadow behind the veil, RGB chromatic dispersion offset, milkiness blend, overscanned sky-plate reflection, and thin-lens `cocRadius` + `discBlur` (`hephaestos-core/wgsl`).
- **Atmosphere**: flowers/oak petals use back-lit subsurface wrap; pollen uses forward Mie-like scatter with area-preserving CoC expansion.

## 5. Blackbody Thermal Emission (`site`)
- Evaluate 3-wavelength Planck ratios (610 / 550 / 465 nm) against a reference temperature (1500 K) driven by an animated quench front across a twisted procedural `BinMesh` ring.
- Pair with `createParticles` curl-noise embers, `createBloom`, and `createGrade({ tonemap: "neutral" })`.

## 6. Volumetric Ground Fog (`ground-fog`)
- **Two-pass nearest layer**: `writeMask: 0` depth prepass on the 256×256 fluid-displaced fog mesh, then `depthCompare: "equal"` premultiplied-alpha raymarch so each screen pixel marches once.
- **Raymarch**: per-MSAA-sample depth unprojection (`texture_depth_multisampled_2d`), quadratically spaced jittered taps (interleaved gradient noise), Henyey-Greenstein isotropic+forward phase (`g ≈ 0.7`), Beer-Lambert transmittance.
- **Lighting**: texel-snapped directional shadow map (`createShadowMap` + `shadowPcf`) plus dynamic point lamps with analytical 2D cylinder soft shadows.

## 7. Multi-Style NPR From One Scene (`styles`)
- One geometry shader (`garden.wgsl`) compiled with WGSL `override STYLE` into three pipelines:
  - `natural`: soft lighting, `createAo`, `createFog`, `createDof`, `createBloom`, `createGrade`.
  - `painted`: `paintedSurface` (wash, bevel wear, pits, moss cover) + `wrapLight` (`stylized/surface`, `stylized/light`) + `createBrush` anisotropic Kuwahara filter (list in `degrade` — 81 taps/px).
  - `cel`: `createRamp` + `rampLight` quantized light bands + `createOutline` ink lines (put outline first so fog/blur cover it) + `pbrNeutral` grade.
- **Outline alpha contract**: `createOutline` reads scene alpha as ink line strength. Write `alpha = 0.0` from thin foliage/grass and flat ground so they do not collapse into solid ink.
