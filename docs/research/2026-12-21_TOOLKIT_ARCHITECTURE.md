# Toolkit architecture

**Date:** 2026-12-21
**Status:** Open

## Description
The shape of Hephaestos Immersive Toolkit: an installable WebGPU package plus a project template, for fast iteration on many immersive websites (awwwards-grade) and installations. It is based on the [WebGPU Toys teardown](2026-12-21_WEBGPU_TOYS_TEARDOWN.md).

## Problem
What is the smallest structure that lets every new client project start in minutes, reach production quality and stay maintainable?

## Research

### Why a kit and not an engine
- Each immersive piece has one visual idea. An engine pushes every scene toward the same look and the same frame cost. A kit lets each piece pay only for what it uses. Bizarro's toys are 50–200 KB and start almost instantly ([teardown](2026-12-21_WEBGPU_TOYS_TEARDOWN.md)).
- His speed (about one toy a day) comes from a template, not from shaders alone: a lifetime shell, a pixel-budget loop, capture mode, a strict JSON step list, a WGSL function library and a small asset format.
- Coupling is what slows an engine down. Adding one feature means fitting it into a shared resource model and keeping all systems consistent. One-off pieces get nothing back for that cost.
- What a kit does not give for free: coherence between heavy systems (GI, shadows, fog, TAA agreeing with each other) and shared resource management. A heavy scene builds that coherence itself, from kit modules plus hand-written glue.

### Stack
- **TypeScript and WGSL on the web.** Bizarro uses Rust only for a native desktop player, and WGSL is what both share. Rust compiled to WASM on the web adds download size, slower boot and a JS↔WASM boundary on every GPU call, for code that is mostly glue. Rust stays out unless a native target becomes a real goal.
- **WebGPU first.** A WebGL2 path is not part of the kit by default. It doubles every shader and pass. Each project chooses its fallback tier (see the production layer below).
- **Vanilla TypeScript and WebGPU only, for now.** The kit and the template depend on no UI framework. Vue/Nuxt components that wrap the kit "plug and play" are a later layer and are out of scope. The kit only has to make them easy: mount and unmount through the shell, with no global state.

### Package and template
Copying lets each project drift freely, but a fix in one project never reaches the others. A package spreads fixes, but every change then has a versioning cost. Bizarro uses both, split by type of code ([teardown: what is shared and what is copied](2026-12-21_WEBGPU_TOYS_TEARDOWN.md#what-is-shared-and-what-is-copied)):
- **Imported:** the shell (three versions over time, used by 54, 16 and 10 toys), the graph validator, the library modules (`Fluid`, `Particles`, `Post`), and small pure WGSL helpers (`hash12` identical in 59 of 59 toys, `agx` in 28 of 36).
- **Copied, then tuned:** anything that defines a scene's look. `studio()` has 18 bodies in 20 toys, and `ggx()` has 13 bodies in 21 toys.

The toolkit follows the same split. The package holds stable infrastructure and small helpers. The template holds starting points that each project copies and edits.

**`@hephaestos/kit`: the installed package (stable, versioned, tree-shakable)**
- `shell`: page lifetime (AbortController plus a reverse-order cleanup list), GPU boot, pixel-budget loop, `?capture` frame stepping, device-loss fallback, and a lazy-loaded debug panel hook.
- `graph`: the validated JSON contract with steps, `after`, `enabled`, `timeScale` and `settings`. The code registers the exact operation names, and any mismatch throws an error.
- `wgsl/*`: small pure helpers with no bindings that projects import unchanged: hash and noise, sRGB and colour space, AgX and Khronos PBR Neutral, YCoCg, luminance. They ship as plain string modules and are assembled by concatenation. There is no shader preprocessor.
- `passes/*`: plug-and-play passes with explicit inputs and outputs, in the form `createBloom(device, {format}) → { resize(w, h), encode(encoder, src, dst) }`. Planned passes: bloom, TAA, fog, shadow map, mip chain, final grade. A pass owns its own textures and nothing else.
- `sim/*`: reusable simulation modules that plug into the graph, as Bizarro's reserved types do: pointer fluid (stable fluids), GPU particles.
- `input`: pointer state (position, velocity, press, with all pointer types), camera controls (orbit, parallax, drift), keyboard.
- `dom`: mapping DOM element rectangles to the canvas, scroll progress, and viewport and DPR changes.
- `assets`: a compact `.bin` mesh format with its loader, texture-array loading with mip generation, a minimal glTF/meshopt reader, an RGBE loader, and KTX2/Basis textures.
- `utils`: bind group from a list of resources, fullscreen draw, a uniform block with named offsets, and math.

**`create-hephaestos`: the copied template, owned by each project (vanilla Vite + TypeScript)**
- `main.ts` wiring the shell and the scene.
- `scene.json` holding the graph and all tuning settings.
- `scene.ts`: one class with the uniforms, pipelines and a `switch` over the graph steps.
- `shaders/`: starting points that the project copies and edits: the studio softbox environment, the GGX surface model, the PCSS shadow kernel, the default material.
- The Vite config, the capture script and the fallback HTML.

### Rules that keep it a kit
1. **Promote by use, not by guess.** Code moves into the kit only after 2–3 projects have used it unchanged.
2. **No central scheduler or resource manager.** Passes are functions the scene calls. The graph only sets order and on/off state.
3. **No shared global uniform layout.** Each pass declares its own bindings.
4. **Pin the kit version per project.** An old site never breaks because the kit moved forward. Use semver with changesets.
5. **Budget the size of every module.** Heavy passes are optional imports and are never pulled in by default.

### Production layer for client websites
1. **Fallback tiers, chosen per project.**
   - Tier A: WebGPU.
   - Tier B: a simpler WebGL2 version of the hero scene, only when the brief needs it.
   - Tier C: a video or poster version that keeps the layout and the story. The `?capture` mode produces this video.

   Most projects need A + C.
2. **Adaptive quality.** The pixel budget alone is not enough on phones, which slow down when they heat up. Watch frame time and step down automatically: first lower resolution, then turn off passes through the graph's `enabled` switches. Respect `prefers-reduced-motion`.
3. **Ready for any framework, tied to none.** An SSR-safe import (no browser globals at module load), one GPU device shared across canvases, and `mount(element) → destroy()` driven by the shell's lifetime. With this, a Vue/Nuxt component can wrap the kit later with only a few lines. That wrapper is out of scope for now.
4. **Linking to the page.** Scroll-linked timelines, 3D content positioned on DOM element rectangles, handing the canvas over between views, and loading progress for the preloader.
5. **Asset weight.** KTX2/Basis compressed textures, and lazy loading per section.
6. **Debug panel.** Load it only on request (for example with `?debug`), so it never enters the production bundle. It edits the graph's `settings` and `enabled` switches live, shows frame time and the current quality tier, and can export the edited `scene.json`.
7. **Error handling.** Keep one explicit status value: `loading`, `running`, `degraded`, `lost`, `fallback`. Report device loss, `uncapturederror` and shader compile errors through one hook. Recover from device loss on its own where possible, and otherwise show the fallback tier.
8. **QA.** A device test matrix: iOS Safari, Android Chrome, low-end laptops.

### Installations
- **Run for days without failing.** Watch memory over long runs, recover from device loss on its own, and add a watchdog that reloads the page. The shell's cleanup discipline supports this.
- **Fixed hardware.** Target maximum quality, turn off adaptive steps, and set a fixed resolution.
- **Kiosk details.** Multiple displays or canvases, custom inputs (sensors, OSC/WebSocket), an attract mode when idle, and `?capture` for producing matching video content.

### Pass tiers
- Phone-first sites use the light passes: bloom, grade, TAA, studio lighting, a single shadow map.
- Installations and desktop heroes can use heavy passes (cascaded shadows, probe GI, volumetric fog). These are optional imports and follow rule 1.

## Conclusion
- Hephaestos Immersive Toolkit is an installable kit (`shell`, `graph`, `wgsl`, `passes`, `sim`, `input`, `dom`, `assets`, `utils`) plus a copied vanilla Vite + TypeScript template. Each project is one scene class driven by a validated JSON graph.
- The split follows Bizarro's practice: import infrastructure and small helpers, and copy and tune anything that defines a scene's look.
- Production readiness comes from the production layer (fallback tiers, adaptive quality, framework-ready mount, DOM sync, compressed textures, debug panel, error handling, installation watchdog), not from more rendering features.
- Scope: vanilla TypeScript and WebGPU only. Vue/Nuxt wrappers come later.
- Next step: set the roadmap goal and cut the first milestones. Order: shell and graph, then the production layer, then passes. No milestone records exist yet.
