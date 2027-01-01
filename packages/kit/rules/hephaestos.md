# Hephaestos Agent Rules

Portable rules for building, refactoring, profiling, and verifying WebGPU + WGSL scenes on `hephaestos-core`.
Copy into `AGENTS.md` or import directly (`@node_modules/hephaestos-core/rules/hephaestos.md`).

## Stack and Philosophy

- **Vanilla TypeScript + raw WebGPU + WGSL** on `hephaestos-core` and Vite.
- **Kit, not engine.** No Three.js, no scene graph, no global uniform layout, no shader preprocessor, no central resource scheduler.
- **Subpath imports only.** There is no root export. Import by path, for example `hephaestos-core/passes/bloom` or `hephaestos-core/wgsl`.
- **Import infrastructure, own the look.** Reuse `hephaestos-core` for shell, graph, passes, simulations, assets, input, DOM tracking, and pure WGSL helpers. Put scene-defining shaders in local `shaders/` or `*.wgsl` files.

## Reading Order

Read only the file needed for the current task:

1. **Module docs** (`node_modules/hephaestos-core/docs/<module>.md`) before using any kit module or writing a helper: `shell`, `graph`, `utils`, `wgsl`, `input`, `dom`, `preload`, `assets`, `passes`, `stylized`, `sim`, `debug`, `installation`.
2. **Workflow skill** (`skills/hephaestos-workflow/SKILL.md`): scene architecture (graph-driven vs direct-mount), procedural generation and baking, WGSL string concatenation, uniform packing, debug panels, and verification.
3. **GPU Gems skill** (`skills/gpu-gems/SKILL.md`): choosing the rendering technique, pass layout, GPU compute algorithm, and profiling bottlenecks.
4. **Shader Craft skill** (`skills/shader-craft/SKILL.md`): writing, reviewing, and debugging WGSL shaders, tone mapping, noise, AA, mips, and NaN guards.
5. **Graphics Glossary skill** (`skills/graphics-glossary/SKILL.md`): exact definitions, math, cost/trade-offs, and WebGPU hooks for CG and GPU terms (SDF, BVH, culling, PBR, SilPOM, octahedral impostors, etc.).

In a scaffolded project, skills live in `.claude/skills/`. In a standalone project using `hephaestos-core`, read them from `node_modules/hephaestos-core/skills/` or install them with `npx hephaestos-skills`.

## Core Workflow Rules

- **Procedural and WGSL first.** Synthesize geometry (vertex-bufferless `@builtin(vertex_index)` / `@builtin(instance_index)` or CPU quantized `BinMesh` via `encodeBinMesh`) and textures (startup GPU bake passes, LUTs) unless external assets are explicitly requested.
- **WGSL concatenation, no preprocessor.** Split shaders by concern (`*.wgsl`), import with `?raw`, and concatenate in dependency order: kit WGSL snippets → generated uniform struct and JS constants → shared local headers → entrypoint.
- **Single source of truth.** Put every tunable parameter in `settings` (`scene.json` for graph-driven scenes, or `settings.ts` typed `satisfies Uniforms` for direct-mount scenes). Never scatter magic tuning numbers in TypeScript or WGSL.
- **Model state explicitly.** Use one status/mode value (for example `"loading" | "running" | "degraded" | "lost" | "fallback"`), never a combination of booleans.
- **Least code that works.** Few or no comments. No abstraction without a second user. Reuse order: kit → this project → new code. Put reusable pure logic in `utils/`. Do not add dependencies or frameworks unless asked.
- **Lazy debug panel.** Load `hephaestos-core/debug` (or a local `./debug.ts` calling `configure(...)`) strictly via dynamic `import()` inside `mount(..., { debug })` so debug code never enters the main bundle. Wire every tunable setting to a control.
- **Graph contract (when using `scene.json`).** Every step name must match in three places: `scene.json`, `STEPS`, and the `switch` in `scene.ts`. Missing or mismatched names throw at runtime.

## Hard WebGPU Invariants

- **Device loss and ownership.** The scene factory runs again after device loss. Register every persistent GPU buffer, texture, pass, and timer with `own(...)`. Pass `signal` to every DOM, pointer, keyboard, and WebSocket listener.
- **Zero allocations in `draw`.** Create and destroy size-dependent textures and bind groups in `resize(w, h)` (or explicit offscreen export resize), never inside `draw`.
- **Parallel async pipeline compilation.** Compile shaders with `ctx.shader(code, label)` and build pipelines in parallel via `Promise.all([...createRenderPipelineAsync(...)])`.
- **Uniform alignment.** `uniformBlock(names)` holds flat `f32` values only. `uniformStruct(name, values)` / `packUniforms(values)` supports `f32`, `vec2f`, and `vec4f` only — never bare `vec3f` (16-byte alignment trap).
- **Deterministic animation.** Drive animation solely from `(dt, time)` passed to `draw()`, never `Date.now()`, `performance.now()`, or `Math.random()`. Use `seededRandom` for repeatability, `snapRate` for seamless loops, and wrap `time` (`time % 600`) to protect float precision.
- **Linear HDR pipeline.** Light, blend, blur, and bloom in linear `rgba16float` (or `rg11b10ufloat` when `rg11b10ufloat-renderable` is available). Tone map once in the final pass (`createGrade` or `agxToneMapLinear` / `pbrNeutralToneMap`), encode sRGB once, and add `dither8` before 8-bit output.
- **Mobile and degrade discipline.** List costly optional passes in `degrade` (`scene.json`) or scale pixel budget, bake resolution, step counts, and bloom mip resolution on coarse pointers (`finePixels` / `coarsePixels`).
- **One-shot bake cleanup.** Destroy temporary meshes, MSAA targets, and scratch compute buffers after one-shot bakes finish (`device.queue.onSubmittedWorkDone()`).

## Verification Gate

- **Typecheck and production build** (`tsc --noEmit && vite build`) must pass before finishing. TypeScript does not validate WGSL.
- **Real WebGPU browser check.** After any shader or pipeline change, open the page in Chrome with WebGPU (or Playwright with `--enable-unsafe-webgpu --ignore-gpu-blocklist --use-angle=d3d11`) and confirm zero console, page, validation, and WGSL errors.
- **Lazy debug isolation.** Confirm debug panel strings (for example `export scene.json`) appear only in the lazy debug chunk.
- **Settings and visual checks.** Confirm every setting has a control in the debug panel, changes the rendered frame, and restores defaults cleanly. Compare accelerated algorithms against a brute-force reference where accuracy matters.
- **GPU timing.** Profile pass durations with `createGpuTimer` under `?debug` (`ctx.setPassTimings(timer.timings)`) instead of guessing bottlenecks.
