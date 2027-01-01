# Color Science, Tone Mapping, Post-Processing, AA & WebGPU Coordinates

## Color Spaces & Alpha
- **Scene-Referred Linear vs sRGB:** Linear light values are proportional to photon flux — **all lighting, blending, filtering, blurring, and mipmapping must occur in linear space**. sRGB applies a piecewise ~`1/2.2` display transfer curve; decode inputs via `-srgb` formats or `srgbToLinear`, encode once at output via `linearToSrgb`.
- **Gamuts & Luminance:** Rec.709 (sRGB primaries; `luma = dot(c, vec3f(0.2126, 0.7152, 0.0722))` — `luminance709`), Rec.2020 (wide HDR gamut used inside AgX), Display-P3.
- **OKLab / OKLCH:** Perceptually uniform color space (lightness `L`, chroma `C`, hue `H`); gradients between complementary colors stay vibrant instead of dipping through muddy grey.
- **YCoCg:** Reversible luminance-chroma transform (`rgbToYcocg` / `ycocgToRgb` in `hephaestos-core/wgsl`) used for TAA neighborhood clamping and chroma compression.
- **Premultiplied vs Straight Alpha:** Straight alpha stores `(R, G, B, A)` unscaled — bilinear filtering bleeds transparent black/garbage into edges (**dark fringes**). **Premultiplied alpha** stores `(R·A, G·A, B·A, A)`, filters cleanly, and supports simultaneous "over" (`srcFactor: "one", dstFactor: "one-minus-src-alpha"`) and additive (`alpha = 0`) compositing in one pass. Required for WebAR transparent canvas compositing (`opsis`).
- **3D LUT & Split Toning:** A `16³–32³` 3D texture maps RGB→RGB film grades (sample inset by half-texel); split toning tints shadows and highlights separately by luminance (`createGrade`).

## HDR, Exposure & Tone Mapping
- **HDR & Exposure (EV):** Render lights into float targets so highlights exceed `1.0`. Multiply by exposure `pow(2.0, stops)` *before* tone mapping.
- **AgX (`agxToneMapLinear`):** Modern filmic inset/outset transform into Rec.2020 with smooth highlight desaturation (bright saturated colors roll gracefully toward white without hue skew). Requires `linearToSrgb` after.
- **Khronos PBR Neutral (`pbrNeutralToneMap`):** Minimal hue/saturation shift for faithful product/stylized albedo reproduction, compressing only past `0.76`.
- **ACES (Narkowicz / Fitted):** Punchy, high-contrast cinema curve (darker toe, slight hue twist on extreme orange/blue emitters).
- **Hable / Filmic:** Soft highlight shoulder (typically pre-scaled).
- **Reinhard & Reversible Tone Mapping:** `c / (1 + luma(c))` — invertible! Wrap **HDR FXAA**, blurs, or **Kuwahara** filters with `compress -> filter -> uncompress` so single super-bright pixels (`100.0`) do not swallow neighbors (`opsis/present.wgsl`).
- **Dithering (`dither8`):** Add ±0.5/255 triangular/hash/blue-noise dither *after* sRGB encoding before storing into 8-bit swapchains to erase gradient banding.

## Post-Processing Kernels
- **Bloom:** Only bloom true HDR emitters (threshold or separate buffer). **Jimenez 13-tap downsample + Karis average** (weights each 2×2 quad by `1 / (1 + luma)` on mip 0) suppresses single-pixel firefly flickering; **tent/Dual-Kawase upsample** accumulates wide soft halos (`hephaestos-core/passes/bloom`).
- **Blur Optimization:**
  - **Separable Gaussian:** `2N` taps (H + V) instead of `N²`.
  - **Bilinear 4-for-9 / tap pairs:** Sample between texels at offset `±w2/(w1+w2)` so hardware bilinear reads 2 texels per tap (halves fetches).
  - **Kawase / Dual-Kawase:** Repeated widening 4-tap diagonals at descending/ascending mip resolutions.
  - **Bicubic 4-tap:** Evaluate cubic B-spline/Catmull-Rom using 4 offset bilinear fetches.
  - **SAT (Summed-Area Table):** Prefix-sum 2D table enabling arbitrary-width `O(1)` box blurs per pixel (needs fp32 precision — `[GG3-39]`).
  - **Bilateral / Depth-Aware Upsampling:** Weight neighbor taps by `exp(-|Δz|/σ)` when compositing ½–¼ res fog, AO, or DoF back to full res to stop halo leaks across foreground edges.
- **Depth of Field (DoF) & Circle of Confusion (CoC):** Thin-lens blur radius `CoC = 0.5 · lens · focal · |1/d - 1/focus| / (fstop · (1 - lens/focus))` (`cocRadius` in `hephaestos-core/wgsl`). Split near-field and far-field layers so sharp foreground does not bleed into blurry background (and vice versa). On out-of-focus particle/bokeh sprites, expand radius by CoC and scale brightness by `1 / area` (`weight²`) to conserve energy; squeeze peripheral discs radially for **cat's-eye optical vignetting**.
- **Motion Blur / Chromatic Aberration / Vignette / Film Grain:** Per-pixel velocity-buffer directional blur; subtle radial RGB UV offset (spectral CA); smooth edge falloff; temporal luminance-masked noise at 24fps (`createGrade`).

## Anti-Aliasing (AA)
- **MSAA & Centroid Interpolation:** Hardware multi-sample coverage (4×) evaluates edges at subpixel locations while running the fragment shader once per pixel. Mark interpolated varyings `@interpolate(perspective, centroid)` on thin shapes (grass blades) so sample extrapolation does not leave edge bounds (`styles/garden.wgsl`). Does **not** anti-alias shader-internal noise/spec aliasing.
- **FXAA:** Post-process luma-edge detection and blur along edge tangents. Fast and eliminates silhouette jaggies; misses subpixel motion shimmer and slightly softens textures. Wrap in reversible tonemap for HDR (`opsis`).
- **SMAA:** Morphological pattern matching (L/U/Z shapes) with subpixel blending — sharper than FXAA, more passes.
- **TAA (Temporal AA):** Jitter projection subpixel offset via **Halton (2,3)** each frame, reproject history via motion vectors, clamp history to current 3×3 neighborhood box in **YCoCg** space (`rgbToYcocg`) to curb ghosting, and call `reset()` on camera cuts (`hephaestos-core/passes/taa`).
- **Progressive Temporal Supersampling:** When the view is stationary, accumulate `N` **R2-jittered** frames with constant-alpha running-mean blending (`srcFactor: "constant", dstFactor: "one-minus-constant"`, `setBlendConstant(1/(n+1))`) for reference-quality AA, soft shadows, and DoF (`silpom/silpom.ts`).

## Cameras, Coordinate Spaces & WebGPU Rules
- **Spaces & WebGPU NDC:** Model → World → View → Clip → **NDC** (`x,y ∈ [-1,1]` with `y` up; **`z ∈ [0,1]`**, unlike OpenGL's `[-1,1]`) → Framebuffer / texture UV (`(0,0)` at **top-left**, `y` down). Matrices are column-major (`M * v`).
- **Reverse-Z:** Map near plane to `z = 1` and far plane (or infinity) to `z = 0` (`depthCompare: "greater"`). Floating-point exponent precision concentrates near `0`, canceling perspective `1/z` bunching and eliminating Z-fighting across vast scenes. Works even with `1/z` stored in `depth16unorm` (`veil`).
- **World Position Reconstruction:** Transform `(uv.x * 2 - 1, 1 - uv.y * 2, depth, 1)` by `invViewProj` and divide `.xyz / .w`. Reused by AO, fog, DoF, decals, and motion blur.
- **HDR Render Target Formats:** `rgba16float` (64 bpp, max 65504, full alpha, universal) vs **`rg11b10ufloat`** (32 bpp, halves bandwidth, unsigned non-negative only, no alpha, requires `rg11b10ufloat-renderable` feature). Use `-srgb` formats strictly for color textures, never normals/heights/masks.
- **Split-f16 Height Encoding:** When `rgba16float` cannot resolve tiny slope deltas for fine normals, store `hi = quantizeToF16(h)` and `lo = (h - hi) * 1024.0` across two channels; difference per channel and recombine `dot(a.xy - b.xy, vec2f(1.0, 1.0/1024.0))` — preserves linearity under hardware bilinear filtering (`veil`).
- **Time Wrapping & NaN Guards:** Wrap shader `time % 600` to keep `sin`/hash float32 precision intact. Guard `sqrt(max(x, 0))`, `clamp(x, -1, 1)` inside `asin`/`acos`, `pow(max(x, 1e-6), y)`, and epsilon every divisor — one NaN poisons entire bloom/TAA mip chains black.
- **WGSL Struct Alignment:** `vec3f` takes **16-byte alignment** (same as `vec4f`) inside uniform/storage structs and silently misaligns packed JS arrays. Always use `f32`, `vec2f`, `vec4f` (`uniformStruct` / `packUniforms`), or flat `f32` (`uniformBlock`).
- **Uniform Control Flow:** `textureSample`, `textureSampleCompare`, `dpdx`, `dpdy`, and `fwidth` compute 2×2 quad derivatives and **must** execute in uniform control flow (WGSL compiler rejects them inside non-uniform branches/loops). Use `textureSampleLevel` or `textureSampleGrad` when sampling inside divergent code.
- **GPU Timestamp Queries (`createGpuTimer`):** Non-blocking ring buffer of `timestamp` query sets resolving per-pass GPU milliseconds 2–3 frames late (`hephaestos-core/passes/timing`).
