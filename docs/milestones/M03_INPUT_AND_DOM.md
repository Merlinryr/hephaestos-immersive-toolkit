# M03: Input and DOM sync

**State:** Planned
**Goal:** Scenes react to pointer, keyboard and scroll, and place 3D content on DOM elements, inside a normal web page.

## Relations
- Depends on: [M02](M02_TEMPLATE.md)
- Enables: [M04](M04_PRODUCTION_LAYER.md)

## Requirements
- [ ] R1: `input/pointer`: position, velocity, press, with mouse, touch and pen; pointer capture; reset on leave and blur.
- [ ] R2: `input/controls`: orbit, parallax and drift cameras with damping; `prefers-reduced-motion` reduces motion.
- [ ] R3: `input/keyboard`: key state scoped to the focused canvas.
- [ ] R4: `dom`: map a DOM element's rectangle to view space; scroll progress per element; viewport and DPR changes.
- [ ] R5: One GPU device shared by several canvases on one page.
- [ ] R6: Canvas hand-over between views: destroy one scene and mount another on the same canvas without a device restart.

## Verification (built right)
- [ ] V1: Tests for velocity smoothing and rectangle-to-view mapping.
- [ ] V2: A demo page with 3 canvases and scroll-linked content runs at 60 fps on a mid-range laptop.
- [ ] V3: 50 hand-overs in a row leave no leaked textures or listeners.

## Validation (built the right thing)
- [ ] VA1: The author builds a scroll-driven page section with one hero canvas tied to DOM layout, on desktop and phone.

## Log
- 2026-12-21: Record created.
