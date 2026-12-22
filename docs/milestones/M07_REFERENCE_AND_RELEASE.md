# M07: Reference project and 1.0

**State:** In progress
**Goal:** One client-grade immersive site and one installation run on the kit, and `hephaestos-core` 1.0 is published.

## Relations
- Depends on: [M06](M06_PASSES_AND_SIM.md)
- Enables: none

## Requirements
- [x] R1: A reference immersive website built from the template, using DOM sync, assets, passes and all fallback tiers.
- [x] R2: An installation build: fixed resolution, adaptive steps off, attract mode on idle, watchdog reload, device-loss recovery.
- [x] R3: Custom input hook for installations (WebSocket or OSC bridge).
- [x] R4: Kit and template documentation: one page per module, with a minimal example.
- [ ] R5: `hephaestos-core` 1.0.0 and `create-hephaestos` 1.0.0 published with changesets.

## Verification (built right)
- [ ] V1: The reference site gets a working tier on iOS Safari, Android Chrome and a low-end laptop.
- [ ] V2: The installation build runs 72 h with stable memory and frame time.
- [ ] V3: A fresh project from the published packages builds with no workspace links.

## Validation (built the right thing)
- [ ] VA1: The author delivers the reference site at awwwards-grade quality and starts the next project from the template in under one hour.

## Log
- 2026-12-21: Record created.
- 2026-12-22: R1 done: `examples/reference`, "Read the colour". Tier A WebGPU, tier B WebGL2, tier C a captured film that follows the scroll. One mesh, one `scene.json`, one timeline (`process.ts`) for all tiers.
- 2026-12-22: R2 and R3 done: `installation.html` and the new `hephaestos-core/installation` (`presence`, `watchdog`, `socket`). `mount` has a `size` option, and the device-loss delay stops at 5 s. OSC needs a UDP to WebSocket bridge outside the browser.
- 2026-12-22: `pnpm --filter reference test:browser` passes in Chrome (D3D11): three tiers, layout at 320 to 1024 px, sensor input, GPU process crash, frozen page. The crash test found an unhandled `onSubmittedWorkDone` rejection in the shell. Fixed.
- 2026-12-22: R4 done: 12 module pages in `packages/kit/docs`, plus a README for each package. `pnpm test` compiles each example.
- 2026-12-22: R5 prepared, not published: both packages are at 1.0.0 with a fixed version group and `pnpm release`. V3 was rehearsed with packed tarballs: a new project outside the workspace installs and builds. Tick V3 after the same check from npm. Open: publish.
- Open for the author: V1 on real iOS Safari, Android Chrome and a low-end laptop; V2 with `pnpm --filter reference soak 72`; VA1.
- 2026-12-22: 15-minute headless soak at 1920x1080 passes (0.25 h: heap +0.02 MB, frame time x1.00, 1 page load(s)). This does not replace the 72 h run (V2).
- 2026-12-22: Package renamed from `@hephaestos/kit` to `hephaestos-core`, so no npm organization is needed. The folder stays `packages/kit`.
- 2026-12-22: `examples/reference` removed and replaced by `site`, the showcase page. R1 and R2 stay done, their code is in commit `2aca607`. The soak test and the installation page went with it, so V1, V2 and VA1 need a new subject.
