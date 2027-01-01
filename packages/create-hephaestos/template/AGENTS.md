# AGENTS.md

## Project

Fill this in before the first feature. If a line is empty and the task depends on it, ask the user, then write the answer here.

- **Idea** (one sentence, one visual idea):
- **Type** (website or installation):
- **Target devices and screen size**:
- **Look references** (links or files, taken as ground truth):
- **Out of scope**:

## Context

A WebGPU scene in vanilla TypeScript and WGSL, built with Vite on `hephaestos-core`. The kit is a set of small modules, not an engine: there is no scene graph and no Three.js. The kit supplies the infrastructure. This project owns the look: edit `shaders/` freely.

| File | Role |
|---|---|
| `main.ts` | Mounts the scene, mirrors status and tier on `<body>` |
| `scene.json` | Source of truth for step order, switches and settings |
| `scene.ts` | One class: pipelines, targets, uniforms and a `switch` over the steps |
| `shaders/` | WGSL files, imported with `?raw` and joined as strings |
| `index.html` | The page and its fallback video for browsers without WebGPU |
| `capture.mjs` | Renders the fallback video and poster |

Read `node_modules/hephaestos-core/docs/<module>.md` before you use a kit module or write a helper: `shell`, `graph`, `utils`, `wgsl`, `input`, `dom`, `preload`, `assets`, `passes`, `stylized` (optional painted, cel and ink looks), `sim`, `debug`, `installation`. Import by path, for example `hephaestos-core/passes/bloom`. There is no root export. Portable rules also live at `node_modules/hephaestos-core/rules/hephaestos.md`.

## Skills

All four are in `.claude/skills/` (sourced from `hephaestos-core/skills/`). If your tool does not load them by itself, open the `SKILL.md`, then only the reference file that you need.

- [hephaestos-workflow](.claude/skills/hephaestos-workflow/SKILL.md): procedural & WGSL scene architecture, baking, uniforms, debug panels, and WebGPU verification.
- [gpu-gems](.claude/skills/gpu-gems/SKILL.md): choose the technique and the pass layout. Read it before you design a rendering feature or optimize one.
- [shader-craft](.claude/skills/shader-craft/SKILL.md): write the shader. Read it before you write, review or debug WGSL.
- [graphics-glossary](.claude/skills/graphics-glossary/SKILL.md): definitions, math, trade-offs, and WebGPU hooks for CG/GPU terms (SDF, BVH, culling, PBR, SilPOM, octahedral impostors, etc.).

## Coding rules

- Write the least code that works. Few or no comments, no abstraction without a second user.
- Reuse first: the kit, then this project, then new code. Put reusable pure logic in `utils/`.
- Keep one source of truth. Tuning values go in `settings` in `scene.json`, not in TypeScript or WGSL.
- Model state as one status value, never as a combination of booleans.
- Do not add a dependency or a framework unless the user asks.

## Scene rules

- A new step needs its name in three places: `scene.json`, `STEPS` and the `switch` in `scene.ts`. A name in `scene.json` that is not in `STEPS` throws.
- A new uniform goes in `NAMES`, then `u.set(name, value)`. `uniformBlock` holds single `f32` values only.
- The scene is created again after a device loss. Release every GPU resource with `own(...)` and give `signal` to every listener.
- Create size-dependent textures in `resize`, and destroy the old ones there. Do not create GPU resources in `draw`.
- Compile with `ctx.shader` and `createRenderPipelineAsync`, in parallel.
- Animate from the `time` and `dt` given to `draw`, never from `Date.now()`, `performance.now()` or `Math.random()`. Capture must give the same frames each time. Use `seededRandom` for random values and `snapRate` for seamless loops.
- Light, blend and blur in linear `rgba16float`. Tone map once, in the last pass, then encode to sRGB.
- List costly optional steps in `degrade` in `scene.json`, so that slow devices can turn them off.

## Commands and checks

- `pnpm dev`: development server. Add `?debug` for the settings panel, which can export `scene.json`.
- `pnpm build`: type check and production build. It must pass before you call a task done. It does not compile WGSL.
- After a shader change, open the page in a WebGPU browser and check the console: WGSL errors show there.
- `pnpm capture`: writes `public/capture.mp4` and `public/poster.png`. Needs Chrome and `ffmpeg`. Run it before a release.
