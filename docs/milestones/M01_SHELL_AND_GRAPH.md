# M01: Shell and graph

**State:** Done
**Goal:** A pnpm workspace with `@hephaestos/kit` that boots WebGPU, runs a frame loop on a pixel budget, captures frames deterministically, and validates a scene graph.

## Relations
- Depends on: none
- Enables: [M02](M02_TEMPLATE.md)

## Requirements
- [x] R1: pnpm workspace with `packages/kit` (TypeScript, ESM, tree-shakable exports per module) and changesets (D14).
- [x] R2: `shell` lifetime: `mount(element) → destroy()`, AbortController signal, reverse-order cleanup list, `pagehide` destroy (D10).
- [x] R3: `shell` status is one value: `loading`, `running`, `lost`, `fallback` (D10).
- [x] R4: GPU boot: adapter, device, canvas configure; device loss and `uncapturederror` go to one error hook.
- [x] R5: Frame loop: `draw(dt)`, pixel-budget resolution (coarse and fine budgets), capped `dt`, capped frames in flight, pause on `visibilitychange` (D8).
- [x] R6: `?capture` disables rAF and exposes `capture.frame()` that steps exactly 1/60 s and resolves after GPU work is done (D9).
- [x] R7: `graph` validator: `version`, `nodes`, `Renderer.stages`, `after` (earlier nodes only), `enabled`, `Group`, `timeScale`, `Clock` chains with cycle detection, `settings`. Unknown, missing or duplicate step names throw. Reserved library node types (`Fluid`, `Particles`, `Post`) chain through `input`, and `output` names the final node; an unknown input, a cycle or a missing output throws (D5).
- [x] R8: `graph` returns per stage an ordered list of enabled steps with resolved time scale.
- [x] R9: `utils`: bind group from a list of resources, fullscreen `draw(3)` pass, uniform block with named float offsets.
- [x] R10: Importing the kit touches no browser global at module load (SSR-safe).

## Verification (built right)
- [x] V1: `pnpm test` covers every graph error path and the ordering result; all pass.
- [x] V2: `pnpm build` emits one entry per module; importing `graph` alone pulls no `shell` code (bundle check).
- [x] V3: Importing the kit in Node without a DOM does not throw.
- [x] V4: A test page calling `capture.frame()` 60 times advances scene time by exactly 1.0 s.

## Validation (built the right thing)
- [x] VA1: The author mounts and destroys a test scene 100 times in a page; GPU memory and listeners return to baseline.

## Log
- 2026-12-21: Record created.
- 2026-12-21: R7 adds library node chaining (`input`, `output`).
- 2026-12-21: R1–R10 and V1–V4 done. 19 node tests pass (graph errors and ordering, utils, SSR import, bundle isolation). V4 checked in Chrome: 60 × `capture.frame()` = 1.0 s. Graph choices: several Renderers merge their stages; a disabled step still counts for registration and as an `after` target; time scale = step × groups × clock.
- 2026-12-21: VA1 verified in Chrome WebGPU (`lifetime.html`, CDP `Performance.getMetrics` + GC after 1.5 s device grace): `canvases left: 0`; baseline `listeners=17, nodes=21, heapMB=1.41`; after 100 cycles `listeners=30, nodes=22, heapMB=2.39`; after 200 cycles `listeners=30, nodes=22, heapMB=2.39` (zero growth across cycles).
