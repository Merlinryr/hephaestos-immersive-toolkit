# Debug Panels, Profiling & Verification

## 1. Settings & Lazy Debug Panel

Keep all tunable parameters in one place:
- Graph-driven scenes: `settings` in `scene.json` with `debug: () => import("hephaestos-core/debug")`.
- Direct-mount scenes: `settings.ts` (exported plain objects typed `satisfies Uniforms`) with `debug.ts`:

```ts
import { configure } from "hephaestos-core/debug";
import { look, material } from "./settings";

export default configure({
  title: "Scene",
  collapsed: true,
  setup(panel) {
    // add folders, sliders, selects, color pickers, curves, vec2/vec4 controls, monitors, buttons
  },
});
```

Load it lazily in `mount`: `debug: () => import("./debug").then((m) => m.default)`.

Useful panel additions proven in experiments:
- **Inspection view mode selector** (`look.view`: 0 final, 1 normals, 2 height, 3 AO, 4 shadow, 5 step count / cost heatmap).
- **Export JSON** button downloading current settings snapshot.
- **Save 4K** button rendering a clean 3840×2160 still on an `OffscreenCanvas` WebGPU context (only possible when render targets can resize independently of display canvas).

## 2. GPU Timing & Performance Budgets

- Gate `createGpuTimer(device)` on `?debug`, pass `timer.timings` to `ctx.setPassTimings(timer.timings)`, and destroy it via `own(...)`.
- Vary one load at a time to locate the bottleneck (resolution → fill, shader length → ALU, texture size/LOD → bandwidth, vertex attributes → fetch).
- Common mobile & 4K safeguards:
  - `finePixels` / `coarsePixels` in `mount` (or `movingPixels` downscale while orbiting, returning to full resolution + progressive accumulation when still).
  - Lower startup bake size on coarse pointers (4096 → 2048).
  - Start bloom at quarter resolution on 4K frames.
  - Run secondary fields (fog, folds, DoF) at half or quarter resolution.
  - Respect `prefers-reduced-motion` (`parallax` and `drift` already do).

## 3. Verification Ladder

Run in order; TypeScript does **not** compile WGSL.

1. **Typecheck and production build**: `tsc --noEmit && vite build`.
2. **Lazy debug chunk check** (`playground/test/verify.mjs`): scan built `dist/assets/*.js` and fail if debug markers (e.g. `"export scene.json"`) appear outside `debug-*.js`.
3. **Real WebGPU browser run (Playwright + Chrome)**:
   Launch Chrome with:
   ```js
   chromium.launch({
     channel: "chrome",
     args: ["--enable-unsafe-webgpu", "--ignore-gpu-blocklist", "--use-angle=d3d11"],
   });
   ```
   Collect all `console` errors and `pageerror` events and assert the array is empty (zero WGSL compile or WebGPU validation errors).
4. **Exhaustive settings wiring test** (`silpom.mjs`, `veil.mjs`):
   - Assert every key in `settings` appears in `debug.ts` source.
   - Snapshot default canvas PNG, nudge each active setting individually, assert the rendered PNG differs, and assert restoring defaults matches the baseline PNG byte-for-byte.
   - Mark speed/simulation keys that are inert while paused, and provide base presets for settings that only trigger in specific regimes (e.g. dispersion only in focus, rim only on steep folds).
5. **Ground-truth & behavioral visual tests**:
   - *Algorithm accuracy*: add a `?reference` query flag running a slow brute-force shader, and assert the accelerated algorithm differs on `< 0.1%` of pixels (e.g. `silpom.mjs` vs brute-force march) while clearly beating the simpler baseline (POM).
   - *Interactive state*: verify jumps create fog craters and heal over time, pointer stir affects only target regions, mode switches hash to unique non-blank images, and DOM overlays track 3D anchors.
   - *Responsive & fallback tiers*: test narrow mobile through ultrawide viewports (320×568 → 2560×1080) and verify Tier C video/SVG fallback renders cleanly without WebGPU.
6. **Deterministic `?capture` video & poster**:
   - With `?capture`, `shell` stops the live loop and exposes `await globalThis.capture.frame()` stepping exactly `1/60 s`.
   - Pipe PNG canvas screenshots into `ffmpeg` (`libx264`, `yuv420p`) to write `public/capture.mp4` and save frame 0 as `public/poster.png`.
   - For long 4K captures in Playwright, stream each frame as a binary `Blob` (~32 MiB/raw frame), close each `VideoFrame` after copying, and call `page.requestGC()` periodically to avoid exhausting browser blob storage.
