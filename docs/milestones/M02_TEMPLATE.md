# M02: Template and first scene

**State:** Planned
**Goal:** `create-hephaestos` produces a vanilla Vite + TypeScript project that renders a lit, tonemapped scene driven by `scene.json`, and records a video with the capture script.

## Relations
- Depends on: [M01](M01_SHELL_AND_GRAPH.md)
- Enables: [M03](M03_INPUT_AND_DOM.md)

## Requirements
- [ ] R1: Template layout: `main.ts`, `scene.json`, `scene.ts` (one class: uniforms, pipelines, `switch` over graph steps), `shaders/`, Vite config, fallback HTML (D2).
- [ ] R2: `@hephaestos/kit/wgsl`: hash and noise, sRGB, luminance, AgX, Khronos PBR Neutral, YCoCg as string modules (D7).
- [ ] R3: Template `shaders/` starting points: studio softbox environment, GGX surface model, default material (D3).
- [ ] R4: Pipelines compile in parallel with `createRenderPipelineAsync`; variants use WGSL `override` constants.
- [ ] R5: Capture script (headless browser) renders N frames through `capture.frame()` into an MP4 and a poster image (D9).
- [ ] R6: Seamless loop helper: animation rates snap to whole cycles for a given loop length.
- [ ] R7: One command creates a project: `pnpm create hephaestos <name>`.

## Verification (built right)
- [ ] V1: A new project builds and runs with no edits; first frame shows the studio-lit default object.
- [ ] V2: Minimal scene bundle is under 60 KB gzipped JS.
- [ ] V3: Capture of a 240-frame loop gives an MP4 whose first and last frames match (seamless).

## Validation (built the right thing)
- [ ] VA1: The author starts a new piece from the template and reaches a lit, captured scene in under one hour.

## Log
- 2026-12-21: Record created.
