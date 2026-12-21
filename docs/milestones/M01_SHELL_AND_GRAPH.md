# M01: Shell and graph

**State:** Planned
**Goal:** A pnpm workspace with `@hephaestos/kit` that boots WebGPU, runs a frame loop on a pixel budget, captures frames deterministically, and validates a scene graph.

## Relations
- Depends on: none
- Enables: [M02](M02_TEMPLATE.md)

## Requirements
- [ ] R1: pnpm workspace with `packages/kit` (TypeScript, ESM, tree-shakable exports per module) and changesets (D14).
- [ ] R2: `shell` lifetime: `mount(element) → destroy()`, AbortController signal, reverse-order cleanup list, `pagehide` destroy (D10).
- [ ] R3: `shell` status is one value: `loading`, `running`, `lost`, `fallback` (D10).
- [ ] R4: GPU boot: adapter, device, canvas configure; device loss and `uncapturederror` go to one error hook.
- [ ] R5: Frame loop: `draw(dt)`, pixel-budget resolution (coarse and fine budgets), capped `dt`, capped frames in flight, pause on `visibilitychange` (D8).
- [ ] R6: `?capture` disables rAF and exposes `capture.frame()` that steps exactly 1/60 s and resolves after GPU work is done (D9).
- [ ] R7: `graph` validator: `version`, `nodes`, `Renderer.stages`, `after` (earlier nodes only), `enabled`, `Group`, `timeScale`, `Clock` chains with cycle detection, `settings`. Unknown, missing or duplicate step names throw. Reserved library node types (`Fluid`, `Particles`, `Post`) chain through `input`, and `output` names the final node; an unknown input, a cycle or a missing output throws (D5).
- [ ] R8: `graph` returns per stage an ordered list of enabled steps with resolved time scale.
- [ ] R9: `utils`: bind group from a list of resources, fullscreen `draw(3)` pass, uniform block with named float offsets.
- [ ] R10: Importing the kit touches no browser global at module load (SSR-safe).

## Verification (built right)
- [ ] V1: `pnpm test` covers every graph error path and the ordering result; all pass.
- [ ] V2: `pnpm build` emits one entry per module; importing `graph` alone pulls no `shell` code (bundle check).
- [ ] V3: Importing the kit in Node without a DOM does not throw.
- [ ] V4: A test page calling `capture.frame()` 60 times advances scene time by exactly 1.0 s.

## Validation (built the right thing)
- [ ] VA1: The author mounts and destroys a test scene 100 times in a page; GPU memory and listeners return to baseline.

## Log
- 2026-12-21: Record created.
- 2026-12-21: R7 adds library node chaining (`input`, `output`).
