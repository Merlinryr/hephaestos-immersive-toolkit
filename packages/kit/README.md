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

## Agent skills and rules

`hephaestos-core` ships portable rules and four Agent Skills for coding agents:

- Rules: `node_modules/hephaestos-core/rules/hephaestos.md` (copy into `AGENTS.md` or import with `@node_modules/hephaestos-core/rules/hephaestos.md`).
- Skills: `node_modules/hephaestos-core/skills/`:

| Skill | Use |
|---|---|
| `hephaestos-workflow` | Procedural & WGSL scene architecture, baking, uniforms, debug panels, verification |
| `gpu-gems` | Rendering techniques, pass layout, GPU compute, bottleneck optimization |
| `shader-craft` | Writing, reviewing, and debugging WGSL shaders |
| `graphics-glossary` | CG & GPU technical glossary (SDF, BVH, culling, PBR, SilPOM, octahedral impostors, etc.) |

Install them into a project:

```sh
npx hephaestos-skills                 # copies all 4 skills to .claude/skills
npx hephaestos-skills .agents/skills  # custom target folder
npx hephaestos-skills --rules         # also copies rules to AGENTS.md (refuses overwrite without --force)
```
