# M02: Template and first scene

**State:** Done
**Goal:** `create-hephaestos` produces a vanilla Vite + TypeScript project that renders a lit, tonemapped scene driven by `scene.json`, and records a video with the capture script.

## Relations
- Depends on: [M01](M01_SHELL_AND_GRAPH.md)
- Enables: [M03](M03_INPUT_AND_DOM.md)

## Requirements
- [x] R1: Template layout: `main.ts`, `scene.json`, `scene.ts` (one class: uniforms, pipelines, `switch` over graph steps), `shaders/`, Vite config, fallback HTML (D2).
- [x] R2: `@hephaestos/kit/wgsl`: hash and noise, sRGB, luminance, AgX, Khronos PBR Neutral, YCoCg as string modules (D7).
- [x] R3: Template `shaders/` starting points: studio softbox environment, GGX surface model, default material (D3).
- [x] R4: Pipelines compile in parallel with `createRenderPipelineAsync`; variants use WGSL `override` constants.
- [x] R5: Capture script (headless browser) renders N frames through `capture.frame()` into an MP4 and a poster image (D9).
- [x] R6: Seamless loop helper: animation rates snap to whole cycles for a given loop length.
- [ ] R7: One command creates a project: `pnpm create hephaestos <name>`.

## Verification (built right)
- [x] V1: A new project builds and runs with no edits; first frame shows the studio-lit default object.
- [x] V2: Minimal scene bundle is under 60 KB gzipped JS.
- [x] V3: Capture of a 240-frame loop gives an MP4 whose first and last frames match (seamless).

## Validation (built the right thing)
- [ ] VA1: The author starts a new piece from the template and reaches a lit, captured scene in under one hour.

## Log
- 2026-12-21: Record created.
- 2026-12-21: R1–R6 and V1–V3 done. V2: 7.1 KB gzipped JS. V3: 240-frame capture, first vs wrap frame max diff 1/255. Fixed transposed AgX matrices in `kit/wgsl`. R7 open: CLI works locally (`node packages/create-hephaestos/index.mjs <name> --kit link:<path>`), `pnpm create hephaestos` needs the packages published. VA1 open (author).
- 2026-12-21: `playground/` (workspace package made by the CLI) replaces the out-of-repo test project and `tools/serve.mjs`. `pnpm play`, `pnpm play:build`, `pnpm play:capture`; `lifetime.html` holds the M01 V4 and VA1 page.
- 2026-12-21: Verified `create-hephaestos` CLI scaffold (`main.ts`, `scene.json`, `scene.ts`, `shaders/*`, `capture.mjs`, `index.html`, `package.json`), `pnpm play:build` (7.45 KB gzipped JS, < 60 KB), and `index.html` first frame in Chrome WebGPU (`status=running`, `std=46.45`, 0 errors). R7 (`pnpm create hephaestos` from npm) awaits M07 R5 publish; VA1 is author workflow timing.
- 2026-12-22: The template includes `AGENTS.md`, `CLAUDE.md` and the `gpu-gems` and `shader-craft` skills, moved from `docs/skills`.
