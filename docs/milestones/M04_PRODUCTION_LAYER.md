# M04: Production layer

**State:** In progress
**Goal:** Every project gets fallback tiers, adaptive quality, error handling and a debug panel for free.

## Relations
- Depends on: [M03](M03_INPUT_AND_DOM.md)
- Enables: [M05](M05_ASSETS.md)

## Requirements
- [x] R1: Fallback tiers per project: A WebGPU, B optional WebGL2 hero hook, C video or poster from capture (D11).
- [x] R2: Adaptive quality: frame-time monitor steps down resolution, then turns off graph steps listed in `scene.json`; steps back up with hysteresis (D8).
- [x] R3: Add the `degraded` status. Status changes reach the page through one event (D10).
- [x] R4: Error hook reports device loss, `uncapturederror` and shader compile errors with context; automatic device-loss recovery with a retry limit.
- [x] R5: Debug panel loads only with `?debug`: live edit of `settings` and `enabled`, frame time, current tier, export of `scene.json`.
- [x] R6: Preloader progress API across asset loads.
- [x] R7: Size budget per kit module checked in CI (D14).

## Verification (built right)
- [x] V1: Forcing `navigator.gpu` off shows tier C; forcing device loss recovers or falls back as configured.
- [x] V2: A synthetic GPU load triggers a step down within 2 s and a step up after the load stops.
- [x] V3: The production bundle contains no debug panel code.

## Validation (built the right thing)
- [ ] VA1: The author runs the device matrix (iOS Safari, Android Chrome, low-end laptop) on the template scene; each device gets a working tier with no manual fix.

## Log
- 2026-12-21: Record created.
- 2026-12-21: R1–R7 and V1–V3 done. Tiers A/B/C, device-loss retry (`maxRetries`, default 2), `onError` with `KitError`, `hephaestos:status` event, adaptive quality (`shell/quality.ts`) with graph `degrade`, lazy `@hephaestos/kit/debug` panel, `@hephaestos/kit/preload`, size budgets (`pnpm size`) and CI. V1/V2 covered by unit tests with fakes and by `playground/production.html` (`?nogpu`, `?nogl`, `?lose`, key L for load, `?debug`). V3 checked by `test/bundle.test.ts` and `playground/verify.mjs`. VA1 open for the author.
