# hephaestos-core

Small WebGPU modules for immersive websites and installations. TypeScript and WGSL, with no dependencies and no engine.

```sh
npm create hephaestos my-scene    # a complete project
npm install hephaestos-core       # the kit alone
```

There is no main entry. Import each module by its path, for example `hephaestos-core/shell`.

| Module | Use |
|---|---|
| [shell](docs/shell.md) | Start, frame loop, quality steps, device loss, fallback tiers |
| [graph](docs/graph.md) | Step order, switches and settings in `scene.json` |
| [utils](docs/utils.md) | Bind groups, uniforms, full-screen passes |
| [wgsl](docs/wgsl.md) | Hash, noise, wind, colour and tone map functions |
| [input](docs/input.md) | Pointer, keyboard, camera controls |
| [dom](docs/dom.md) | Page elements in canvas space, scroll progress |
| [preload](docs/preload.md) | Load progress |
| [assets](docs/assets.md) | Meshes, textures, HDR, KTX2 |
| [passes](docs/passes.md) | Bloom, grade, TAA, shadow, fog, ambient occlusion, depth of field, GPU times |
| [stylized](docs/stylized.md) | Optional looks: painted surfaces, light ramps, outlines, brush strokes |
| [sim](docs/sim.md) | Fluid and particles |
| [debug](docs/debug.md) | Live settings panel |
| [installation](docs/installation.md) | Idle detection, watchdog, sensor socket |

Add `@webgpu/types` for TypeScript. Tier A needs a browser with WebGPU.
