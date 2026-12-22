# create-hephaestos

Makes a WebGPU project with [`@hephaestos/kit`](https://www.npmjs.com/package/@hephaestos/kit), Vite and TypeScript.

```sh
pnpm create hephaestos my-scene
cd my-scene
pnpm install
pnpm dev
```

The project starts with a lit object in a studio. All files are yours to change.

| File | Use |
|---|---|
| `main.ts` | Mounts the scene and shows its status on `<body>` |
| `scene.json` | Step order, switches and settings |
| `scene.ts` | One class: pipelines, targets and a `switch` over the steps |
| `shaders/` | Studio light, GGX surface, material, scene and tone map. Copy and tune |
| `index.html` | The page and its fallback video |
| `capture.mjs` | Writes the fallback video and poster |
| `AGENTS.md` | Scope, context and rules for coding agents. Fill in its Project section first. `CLAUDE.md` imports it |
| `.claude/skills/` | `gpu-gems` (techniques) and `shader-craft` (shader writing) |

To add a step, put its name in `scene.json`, in `STEPS` and in the `switch` in `scene.ts`. A name that is missing in one place throws an error.

- `pnpm dev`: development server. Add `?debug` to the URL for the settings panel, then export `scene.json`.
- `pnpm build`: type check and production build in `dist`.
- `pnpm capture`: writes `public/capture.mp4` and `public/poster.png`. Needs Chrome and `ffmpeg`. Run it before a release, because browsers without WebGPU show these files.

`--kit <spec>` replaces the kit version, for example `--kit link:/path/to/kit`.

## Credits

The skills in `.claude/skills/` are summaries with links to their sources: `gpu-gems` from the NVIDIA GPU Gems books, `shader-craft` from the [GM Shaders](https://mini.gmshaders.com) articles by XorDev. The rights to the original texts and code snippets stay with their authors. The MIT license covers the rest of this package.
