# Scene Architecture & Lifecycle

Every Hephaestos scene uses one of two shapes. Pick the smallest one that satisfies the brief.

## 1. Graph-Driven Template Shape

Used by `create-hephaestos`, `playground/experiments/studio`, and `site/`.

| File | Responsibility |
|---|---|
| `main.ts` | Calls `mount(app, (ctx) => Scene.create(ctx, graph), opts)`, mirrors `hephaestos:status` (`status`, `tier`) onto `document.body.dataset`. |
| `scene.json` | Single source of truth: `version`, `nodes` (`Clock`, `Renderer`, optional `Group`), `stages.update`/`stages.draw`, `after` ordering, `degrade`, `settings`. |
| `scene.ts` | One class implementing `Scene`: `parseGraph(json, STEPS)`, `ctx.setGraph(graph)`, pipelines, targets, uniforms, `switch` over `graph.stages`. |
| `shaders/` | Stage/concern WGSL modules imported with `?raw` (`studio.wgsl`, `ggx.wgsl`, `material.wgsl`, `scene.wgsl`, `tonemap.wgsl`). |
| `index.html` | Canvas mount + fallback video/poster/SVG for Tier C. |
| `capture.mjs` | Drives `?capture` in headless Chrome + `ffmpeg` to produce `public/capture.mp4` and `public/poster.png`. |

Key rules:
- Register every step name in three places: `scene.json`, `STEPS`, and the `switch` in `scene.ts`. Mismatches throw inside `parseGraph`.
- Read `graph.stages.update` and `graph.stages.draw` every frame — `graph.setEnabled(...)` (called by adaptive degrade and the debug panel) replaces them.
- Pass `debug: () => import("hephaestos-core/debug")` to auto-infer controls from `graph.settings` and enable `export scene.json`.
- Use `degrade: [...]` (first entry turns off first) for costly optional steps (`Bloom`, `Ao`, `Dof`, `Brush`).

## 2. Direct-Mount Experiment Shape

Used by `ground-fog`, `opsis`, `particle-field`, `silpom`, `styles`, and `veil`.

| File | Responsibility |
|---|---|
| `<name>.ts` | Calls `mount(stage, async (ctx) => ({ resize, draw }), opts)`. Owns pipelines, targets, camera/input, and command encoding. |
| `settings.ts` / `controls.ts` | Mutable JS object(s) typed `satisfies Uniforms` (or `look`/`material`/`bloom`/`state`) — single source of truth shared by uniforms and debug UI. |
| `debug.ts` | Exports `configure({ title, collapsed, setup(panel) })` from `hephaestos-core/debug`, imported lazily via `debug: () => import("./debug").then((m) => m.default)`. |
| `bake.ts` / `landscape.ts` | One-shot (or live re-bakeable) GPU bake passes that generate textures, heightmaps, peak pyramids, noise, skies, or impostor plates. |
| `simulation.ts` / `fluid.ts` / `field.ts` | Compute solvers, particle buffers, or procedural instance placement. |
| `utils/*.ts` (or domain files) | Pure CPU geometry, coastline/coordinate math, gestures, WebAR pose math, world/collision helpers. |
| `*.wgsl` | Small, concern-split WGSL shaders concatenated in JS. |
| `test/<name>.mjs` | Headless Playwright WebGPU verification script. |

Choose this shape when the scene needs custom multi-pass compute pipelines, live re-bakeable materials, hardware scissor splits, temporal accumulation, custom debug actions (`Save 4K`, inspection modes), or premultiplied WebAR compositing.

## 3. `hephaestos-core` Module Map

No root `"."` export exists. Import each module by subpath and read `node_modules/hephaestos-core/docs/<module>.md` first.

| Namespace | Subpaths | Role |
|---|---|---|
| `shell` | `shell` | `mount`, frame loop, pixel budget, adaptive quality, device loss retry, Tiers A/B/C, `?capture` |
| `graph` | `graph` | `parseGraph`, `stages`, `degrade`, `settings`, `setEnabled`, `toJSON` |
| `utils` | `utils` | `bindGroup`, `groupLayout`, `fullscreenPass`, `fullscreenPipeline`, `fullscreenVS`, `fullscreenUvVS`, `uniformBlock`, `uniformStruct`, `packUniforms`, `bufferFrom`, `seededRandom`, `snapRate`, `workgroups`, `additive`, `checkShader`, `pixelRatio`, `clampDelta`, `hexToRgba` |
| `wgsl` | `wgsl`, `wgsl/film`, `wgsl/noise-texture`, `wgsl/wind` | Pure WGSL strings (`hash`, `noise`, `srgb`, `luminance`, `agx`, `pbrNeutral`, `ycocg`, `lens`) + texture-backed film LUT, noise texture, shared wind |
| `input` | `input` | `pointer`, `keyboard`, `orbit`, `orbitAngles`, `orbitEye`, `parallax`, `drift`, `damp`, `clamp` |
| `dom` | `dom` | `track` (clip-space element rects, scroll `progress`, `visible`), `viewport` |
| `preload` | `preload` | `createPreloader`, `fetchWithProgress` |
| `assets` | `assets`, `assets/mesh`, `assets/texture`, `assets/ktx2`, `assets/gltf`, `assets/hdr`, `assets/section` | `BinMesh` encode/upload/unpack, `smoothNormals`, `generateMips`, texture arrays, KTX2, glTF, HDR, lazy section loader, `hephaestos-mesh` CLI |
| `passes` | `passes` (light 4 + types), `passes/mipchain`, `passes/bloom`, `passes/grade`, `passes/timing`, `passes/taa`, `passes/shadow`, `passes/fog`, `passes/ao`, `passes/dof` | Uniform `{ resize, encode, destroy }` screen/shadow passes and `createGpuTimer` |
| `sim` | `sim/fluid`, `sim/particles` | 2D pointer-driven Navier-Stokes fluid, 2D screen-space particles |
| `stylized` | `stylized/light`, `stylized/surface`, `stylized/outline`, `stylized/brush` | Optional NPR looks (isolated from core kit) |
| `debug` | `debug` | Lazy `?debug` panel, `configure`, `createPanel`, `sampleCurve`, `bakeCurveLUT` |
| `installation` | `installation` | `presence` (`attract`/`active`), `watchdog`, reconnecting JSON `socket` |

## 4. Shell Lifecycle, Tiers & Integration

- **`SceneContext`**: `{ device, context, canvas, format, signal, own, shader, setGraph, setPassTimings }`.
- **Clean teardown on device loss**: `own(fn)` runs in reverse registration order when a device session ends or `handle.destroy()` is called. Pass `signal` to every `addEventListener`, `pointer`, `keyboard`, `socket`, and `watchdog`. Guard async startup steps with `if (signal.aborted) return { draw() {} };`.
- **Status & fallback tiers**: Listen to `hephaestos:status` (`{ status, tier, level, error }`). One status value: `loading | running | degraded | lost | fallback`. Tier `A` = WebGPU, `B` = optional `webgl2` callback, `C` = HTML video/poster/SVG fallback (`fallback: ""` when the page supplies its own).
- **Pixel budgets & fixed resolution**: Default `finePixels: 1.85e6`, `coarsePixels: 0.95e6`. For installations set `size: [3840, 2160]`, `adaptive: false`, `maxRetries: Infinity`, plus `presence` + `watchdog` + WebSocket `socket` (bridge UDP OSC to JSON externally).
- **DOM synchronization**: Use `track([...elements], canvas, signal)` and call `slots.update()` once per frame before writing styles. Skip rendering invisible slots. For floating HTML hotspots over 3D points, mirror the GPU projection matrix on CPU.
- **WebAR premultiplied canvas**: The shell configures the canvas opaque by default. For AR camera overlays, call `context.configure({ device, format, alphaMode: "premultiplied" })` inside the scene factory, composite the tracked camera underneath, transform world pose into local object coordinates on CPU, and clear with zero alpha where empty.
- **Shared geometry for Tier C fallback**: Export pure parametric shape builders (as in `site/ring.ts`) so both WebGPU `BinMesh` and build-time SVG generators consume the same math.
