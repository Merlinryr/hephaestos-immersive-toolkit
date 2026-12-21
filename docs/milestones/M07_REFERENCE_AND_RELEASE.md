# M07: Reference project and 1.0

**State:** Planned
**Goal:** One client-grade immersive site and one installation run on the kit, and `@hephaestos/kit` 1.0 is published.

## Relations
- Depends on: [M06](M06_PASSES_AND_SIM.md)
- Enables: none

## Requirements
- [ ] R1: A reference immersive website built from the template, using DOM sync, assets, passes and all fallback tiers.
- [ ] R2: An installation build: fixed resolution, adaptive steps off, attract mode on idle, watchdog reload, device-loss recovery.
- [ ] R3: Custom input hook for installations (WebSocket or OSC bridge).
- [ ] R4: Kit and template documentation: one page per module, with a minimal example.
- [ ] R5: `@hephaestos/kit` 1.0.0 and `create-hephaestos` 1.0.0 published with changesets.

## Verification (built right)
- [ ] V1: The reference site gets a working tier on iOS Safari, Android Chrome and a low-end laptop.
- [ ] V2: The installation build runs 72 h with stable memory and frame time.
- [ ] V3: A fresh project from the published packages builds with no workspace links.

## Validation (built the right thing)
- [ ] VA1: The author delivers the reference site at awwwards-grade quality and starts the next project from the template in under one hour.

## Log
- 2026-12-21: Record created.
