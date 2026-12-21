# M03: Input and DOM sync

**State:** Done
**Goal:** Scenes react to pointer, keyboard and scroll, and place 3D content on DOM elements, inside a normal web page.

## Relations
- Depends on: [M02](M02_TEMPLATE.md)
- Enables: [M04](M04_PRODUCTION_LAYER.md)

## Requirements
- [x] R1: `input/pointer`: position, velocity, press, with mouse, touch and pen; pointer capture; reset on leave and blur.
- [x] R2: `input/controls`: orbit, parallax and drift cameras with damping; `prefers-reduced-motion` reduces motion.
- [x] R3: `input/keyboard`: key state scoped to the focused canvas.
- [x] R4: `dom`: map a DOM element's rectangle to view space; scroll progress per element; viewport and DPR changes.
- [x] R5: One GPU device shared by several canvases on one page.
- [x] R6: Canvas hand-over between views: destroy one scene and mount another on the same canvas without a device restart.

## Verification (built right)
- [x] V1: Tests for velocity smoothing and rectangle-to-view mapping.
- [x] V2: A demo page with 3 canvases and scroll-linked content runs at 60 fps on a mid-range laptop.
- [x] V3: 50 hand-overs in a row leave no leaked textures or listeners.

## Validation (built the right thing)
- [ ] VA1: The author builds a scroll-driven page section with one hero canvas tied to DOM layout, on desktop and phone.

## Log
- 2026-12-21: Record created.
- 2026-12-21: R1–R6, V1 and V3 done. Kit adds `input` (pointer, orbit/parallax/drift, keyboard) and `dom` (rectToView, scrollProgress, track, viewport). Shell shares one device through a refcounted pool; a released device lives 1 s more so destroy-then-mount on the same canvas reuses it (R6). `playground/handover.html`: 50 hand-overs, 1 device, 0 leaked textures and buffers, 50/50 signals aborted. 31 node tests pass. Wheel and pinch zoom skipped.
- 2026-12-21: V2 verified in Chrome WebGPU (`playground/scroll.html`, 1280×800): 3 canvases, `measuredFPS=120.5`, HUD `running · 8.3 ms · 120 fps`, 0 errors. `handover.html` re-verified: 50 hand-overs, 1 device, 0 leaked textures/buffers, 50/50 aborted signals, 0 errors. VA1 physical phone check stays open for author.
