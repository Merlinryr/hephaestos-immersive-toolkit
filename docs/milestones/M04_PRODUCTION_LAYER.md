# M04: Production layer

**State:** Planned
**Goal:** Every project gets fallback tiers, adaptive quality, error handling and a debug panel for free.

## Relations
- Depends on: [M03](M03_INPUT_AND_DOM.md)
- Enables: [M05](M05_ASSETS.md)

## Requirements
- [ ] R1: Fallback tiers per project: A WebGPU, B optional WebGL2 hero hook, C video or poster from capture (D11).
- [ ] R2: Adaptive quality: frame-time monitor steps down resolution, then turns off graph steps listed in `scene.json`; steps back up with hysteresis (D8).
- [ ] R3: Add the `degraded` status. Status changes reach the page through one event (D10).
- [ ] R4: Error hook reports device loss, `uncapturederror` and shader compile errors with context; automatic device-loss recovery with a retry limit.
- [ ] R5: Debug panel loads only with `?debug`: live edit of `settings` and `enabled`, frame time, current tier, export of `scene.json`.
- [ ] R6: Preloader progress API across asset loads.
- [ ] R7: Size budget per kit module checked in CI (D14).

## Verification (built right)
- [ ] V1: Forcing `navigator.gpu` off shows tier C; forcing device loss recovers or falls back as configured.
- [ ] V2: A synthetic GPU load triggers a step down within 2 s and a step up after the load stops.
- [ ] V3: The production bundle contains no debug panel code.

## Validation (built the right thing)
- [ ] VA1: The author runs the device matrix (iOS Safari, Android Chrome, low-end laptop) on the template scene; each device gets a working tier with no manual fix.

## Log
- 2026-12-21: Record created.
