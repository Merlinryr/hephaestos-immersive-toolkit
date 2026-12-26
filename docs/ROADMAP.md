# Roadmap

| | |
|---|---|
| **Updated** | 2026-12-22 |
| **Goal** | An installable WebGPU kit plus a project template for fast, production-grade immersive websites and installations. |
| **References** | [Toolkit architecture](research/2026-12-21_TOOLKIT_ARCHITECTURE.md) · [WebGPU Toys teardown](research/2026-12-21_WEBGPU_TOYS_TEARDOWN.md) |

Status: `Planned` · `In progress` · `Done` · `Dropped`. Each milestone has a record in [milestones/](milestones/) named `M0X_MILESTONE_TITLE.md`. Milestones are strictly linear: finish `M0k` before starting `M0(k+1)`.

## Goals

1. **Fast start.** A new project goes from template to a running, lit, captured scene in under one hour.
2. **Production grade.** Every project ships with a fallback, adaptive quality, error handling and a debug panel, with no extra work.
3. **Small and fast.** A minimal scene stays under 60 KB of gzipped JS and shows its first frame in under 1 s on a mid-range phone.
4. **Modular.** A project imports only what it uses. No module depends on a module it does not need.
5. **Stable over time.** An old project never breaks because the kit moved forward.

## Architectural decisions

| # | Decision | Why |
|---|---|---|
| D1 | **A kit, not an engine.** No central scheduler, scene graph or resource manager. | Each immersive piece has one visual idea. Coupling slows every new feature. |
| D2 | **Two deliverables:** `hephaestos-core` (installed) and `create-hephaestos` (copied template). | Fixes spread through the package. Projects stay free to drift where they need to. |
| D3 | **Import infrastructure, copy the look.** Shell, graph, helpers, passes and loaders are imported. Lighting and material functions are template starting points that projects copy and tune. | This is what Bizarro does in practice (shared `hash12` in 59/59 toys, 18 versions of `studio()` in 20 toys). |
| D4 | **Vanilla TypeScript, WGSL and WebGPU.** No UI framework, no Rust/WASM on the web. | Least glue, smallest bundles. Vue/Nuxt wrappers come later as a thin layer. |
| D5 | **One JSON graph per scene** (`scene.json`) holds step order (`after`), switches (`enabled`), per-step time (`timeScale`) and all tuning `settings`. The code registers exact step names; any mismatch throws. | One source of truth for order, quality steps and tuning. The debug panel edits it live. |
| D6 | **Passes are plain functions with explicit inputs and outputs:** `create(device, opts) → { resize, encode(encoder, src, dst) }`. A pass owns its own textures and bindings. | Plug and play, with no shared global layout. |
| D7 | **WGSL as plain string modules**, assembled by concatenation. No shader preprocessor. | Readable, tree-shakable, no build magic. |
| D8 | **Resolution from a pixel budget,** not from presets: `min(2, dpr, sqrt(budget / area))`. Adaptive quality steps down resolution, then graph switches. | Stable cost across screens; quality steps reuse D5. |
| D9 | **Deterministic capture** (`?capture`) steps exactly 1/60 s per call. | Fallback videos, previews, goldens and installation content come from the same code. |
| D10 | **Explicit lifetime and status.** `mount(element) → destroy()` with an AbortController; one status value: `loading`, `running`, `degraded`, `lost`, `fallback`. | Safe route changes, framework wrappers later, no boolean state machines. |
| D11 | **WebGPU first, fallback tiers per project:** A WebGPU, B optional WebGL2 hero, C video or poster. | Full reach without doubling every shader by default. |
| D12 | **Compact asset formats:** own `.bin` mesh (quantized 16-byte vertex), texture arrays, KTX2/Basis, minimal glTF/meshopt reader. | Fast loading and small memory on phones. |
| D13 | **Promote by use.** Code enters the kit only after 2–3 projects used it unchanged. | Keeps the kit small and proven. |
| D14 | **Versioning:** pnpm workspace, semver with changesets, kit version pinned per project. Size budget checked per module in CI. | Old sites stay stable; size regressions fail early. |
| D15 | **Neutral core, optional looks.** Passes and `wgsl` stay neutral by default. Opinionated looks live in `stylized/`, one import path each. No other module imports them, and a test checks this. | The kit must serve any shading style. This is an exception to D3 and D13: the author asked for these looks in the kit before a second project used them. |

## Milestones

| # | Milestone | State | Record |
|---|---|---|---|
| M01 | Shell and graph | Done | [M01](milestones/M01_SHELL_AND_GRAPH.md) |
| M02 | Template and first scene | Done | [M02](milestones/M02_TEMPLATE.md) |
| M03 | Input and DOM sync | Done | [M03](milestones/M03_INPUT_AND_DOM.md) |
| M04 | Production layer | Done | [M04](milestones/M04_PRODUCTION_LAYER.md) |
| M05 | Assets | Done | [M05](milestones/M05_ASSETS.md) |
| M06 | Passes and simulations | Done | [M06](milestones/M06_PASSES_AND_SIM.md) |
| M07 | Reference project and 1.0 | In progress | [M07](milestones/M07_REFERENCE_AND_RELEASE.md) |

## Out of scope for v1

- Vue/Nuxt components (the kit stays ready for them through D10).
- Rust, WASM or native targets.
- A full WebGL2 port of the kit.
- A visual editor.
