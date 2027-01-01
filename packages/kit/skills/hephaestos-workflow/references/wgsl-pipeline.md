# WGSL Pipeline, Uniforms & Pass Conventions

Hephaestos uses zero shader preprocessors. Shaders are plain WGSL files imported with Vite `?raw` and joined as strings.

## 1. WGSL Assembly Order

Import fragments with `?raw` and concatenate in strict dependency order:

1. **Kit WGSL chunks** (`hephaestos-core/wgsl`: `hash`, `noise`, `srgb`, `luminance`, `agx`, `pbrNeutral`, `ycocg`, `lens`; subpaths: `filmLookup`, `noiseTexture`, `wind`; passes/stylized: `shadowPcf`, `shadowPcss`, `stylizedLight`, `paintedSurface`; assets: `unpackBinPosition`). Include `fullscreenVS` or `fullscreenUvVS` when building a custom full-screen module.
2. **Generated uniform struct + JS numeric constants**:
   - `uniformStruct("Scene", uniforms)` (or explicit `struct U { ... }` from `NAMES`).
   - Injected compile-time constants: ``const size = ${size}.0; const tile = ${tile}; const octant = array(${cuts.map((c) => `vec4f(${c.join(", ")})`).join(", ")});``.
3. **Shared local WGSL headers** (`common.wgsl`, `params.wgsl`, `space.wgsl`, `camera.wgsl`, `noise.wgsl`, `shell.wgsl`, `march.wgsl`).
4. **Entrypoint module** (`scene.wgsl`, `fog.wgsl`, `shade.wgsl`, `present.wgsl`, etc.).

Compile every module with `ctx.shader(code, label)` so compile errors flow through `onError` and `hephaestos:status`. Build pipelines in parallel:

```ts
const [shade, tone] = await Promise.all([
  device.createRenderPipelineAsync({ layout: "auto", vertex: { module: shaded, entryPoint: "vs" }, fragment: { module: shaded, entryPoint: "fs", targets: [{ format: HDR }] } }),
  device.createRenderPipelineAsync({ layout: "auto", vertex: { module: toned, entryPoint: "vs" }, fragment: { module: toned, entryPoint: "fs", targets: [{ format }], constants: { TONEMAP: 0 } } }),
]);
```

Note: `fullscreenPipeline` from `hephaestos-core/utils` is convenient for small helper passes, but it calls `createRenderPipeline` synchronously and always prepends `fullscreenUvVS`.

## 2. Uniform Packing Rules

Choose the lightest mechanism that matches your data:

| Helper | Use when | Alignment rule |
|---|---|---|
| `uniformStruct(name, obj)` + `packUniforms(obj)` | Scene/material settings (`look`, `material`) | `f32`, `vec2f`, `vec4f` only. Auto-pads layout and keeps WGSL and JS in exact sync. Pad 3D vectors to `vec4f` (never bare `vec3f`). |
| `uniformBlock(names)` | Simple scalar uniforms (`time`, `angle`, `w`, `h`) | Flat `f32` array only. Avoids `vec3f` alignment traps completely. |
| Raw `Float32Array` | Matrix-heavy structs (`mat4x4f` view/proj/invViewProj) | Match WGSL 16-byte struct alignment explicitly. |

Keep `settings` as the single source of truth; copy into the packed object each frame (or when dirty) and write once with `device.queue.writeBuffer(buf, 0, data)`.

## 3. Bind Group Layouts

Use `groupLayout(device, kinds, visibility)` + `bindGroup(device, layout, resources)` when multiple pipelines share bindings or when you need explicit visibility (`1` vertex, `2` fragment, `4` compute; default `6` = fragment | compute):

- `KINDS`: `tex`, `depth`, `depthMs`, `sampler`, `compare`, `nearest`, `uniform`, `storage`, `read`, `image` (`write-only rgba16float`).
- For single-pipeline passes, `layout: "auto"` + `pipeline.getBindGroupLayout(0)` is shorter and avoids mismatch boilerplate.
- Rebuild bind groups in `resize(w, h)` whenever a referenced texture is recreated.

## 4. Pipeline Specialization (`override`)

Prefer WGSL `override` constants over string-munging `#ifdef` hacks or duplicate shader files:

```wgsl
override TONEMAP: u32 = 0u;
override STYLE: u32 = 0u;
override bladeCount: f32 = 1000.0;
```

Supply values via `constants: { TONEMAP: 0 }` in `createRenderPipelineAsync`. The GPU compiler dead-strips unused branches.

## 5. Render Target & Precision Formats

- **HDR scene & post buffers**: `rgba16float` with `RENDER_ATTACHMENT | TEXTURE_BINDING`. Optionally downgrade to `rg11b10ufloat` when `device.features.has("rg11b10ufloat-renderable")` and alpha is not needed (halves bandwidth for large 4K particle/bloom passes).
- **Color textures (albedo/sRGB sprites)**: `rgba8unorm-srgb`. Data textures (normals, slopes, masks, LUTs, noise): linear formats (`rgba8unorm`, `rg16float`, `r16float`, `r8unorm`, `r32float`).
- **Depth buffers**: `depth32float` (standard), `depth24plus` (compact), or reverse-Z `1 / z` in `depth16unorm` (for tight bandwidth + better far precision on open meadows).
- **Split-f16 precision for fine gradients** (used in `veil` membrane height): when `rgba16float` quantizes away subtle height deltas needed for normals, store `hi = quantizeToF16(h)` and `lo = (h - hi) * 1024.0` in two channels. Take differences per channel then combine: `dot(a.xy - b.xy, vec2f(1.0, 1.0 / 1024.0))`. Both parts stay linear under hardware bilinear filtering.

## 6. Pass Order & Hardware Idioms

Canonical pass order (every kit pass takes `{ resize, encode, destroy }`):

`scene → outline (stylized) → ao → fog → dof → bloom → brush (stylized) → grade`

- **Single output pass**: `createGrade` tone maps, applies vignette/grain, encodes sRGB, and dithers (`dither8`). Replace a custom `tonemap.wgsl` with `createGrade` — never run both.
- **Depth prepass for transparent/volumetric layers** (`ground-fog`): draw nearest layer with `writeMask: 0` to populate depth, then draw with `depthCompare: "equal"` so overlapping fog pixels shade once.
- **MSAA depth reads**: create `ao`/`fog`/`dof`/`outline` with `multisampled: true` when reading a 4× MSAA depth texture; in custom WGSL use `texture_depth_multisampled_2d` with `textureLoad` per sample index.
- **Hardware scissor split-screen** (`silpom`): run two techniques into one target using `pass.setScissorRect(x, y, w, h)` to compare algorithms side by side with zero extra render target.
- **Progressive temporal running mean** (`silpom`): blend with `{ srcFactor: "constant", dstFactor: "one-minus-constant" }` and call `pass.setBlendConstant([k, k, k, k])` where `k = 1 / (sampleIndex + 1)`, jittering subpixel UVs with the R2 quasirandom sequence (`0.7548777`, `0.5698403`). Reset `sampleIndex = 0` on any camera, slider, or material change.
- **Uniform control flow**: keep `textureSample`, `dpdx`, `dpdy`, and `fwidth` outside non-uniform branches; use `textureSampleLevel` or `textureSampleGrad` inside loops and conditional paths.
