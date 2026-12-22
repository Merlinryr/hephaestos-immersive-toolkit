# Setup

## 1. Requirements

- Node.js 22 or newer.
- pnpm 12. Run `corepack enable` once. Corepack reads the version from `package.json`.
- Chrome or Edge with WebGPU. Safari and Firefox fall back to tier B or C.
- Optional: `ffmpeg` on `PATH`, for `capture` (fallback video and poster).

## 2. Install

```sh
pnpm install
pnpm build          # builds @hephaestos/kit into packages/kit/dist
```

The playground and new projects import the kit from `dist`. After you change kit source, run `pnpm build` again, or keep a watcher open:

```sh
pnpm --filter @hephaestos/kit exec tsc -p . --watch
```

## 3. Test experiments in the playground

```sh
pnpm play           # builds the kit, then starts Vite
```

Open the URL that Vite prints (usually http://localhost:5173). The home page is a gallery. Each card opens one experiment. Use the browser back button to return.

| Page | What it shows | Useful queries |
|---|---|---|
| `experiments/studio/` | Template scene (graph, shaders, `scene.json`) | `?debug` debug panel |
| `experiments/particle-field/` | 3D particle field and land-only Earth | Space switches modes. Move to stir, drag to turn Earth. P pauses, F toggles fullscreen, H hides the controls. `?debug` opens every parameter, Save 4K included. |
| `experiments/scroll/` | Scroll-linked and inline canvases, input | |

To add an experiment: create `playground/experiments/<name>/index.html` and `<name>.ts` next to it, add `<name>` to `pages` in `playground/vite.config.ts`, add a 640 × 360 thumbnail to `playground/thumbs/`, and add a card to `playground/index.html`. Shaders shared by pages stay in `playground/shaders/`. Test scripts and `capture.mjs` live in `playground/test/`.

## 4. Automated checks

```sh
pnpm test                                   # unit tests (all packages)
pnpm size                                   # bundle size budgets
pnpm play:build                             # type-check + production build of the playground
pnpm --filter playground test:studio        # debug panel, real Chrome WebGPU
pnpm --filter playground test:particle-field # WebGPU rendering, morph, cursor, controls and 4K PNG
pnpm --filter playground test:particle-field --bench # 4K live playback, needs an 80 Hz or faster display
```

The browser tests need `pnpm play:build` first. They use your installed Chrome through `playwright-core`.

The particle field runs at the display pixel ratio up to 8.29 MP. The color button opens the Copper and Silver looks, three color stops, focus, aperture, bloom and lattice controls. **Save 4K** renders a clean 3840 × 2160 PNG. Use `?mode=earth`, `?look=silver` or `?clean` to set the initial view.

Measure live playback with `--bench`. The kit's `?capture` mode steps at a fixed 1/60 s and waits for the GPU. If 4K slows down, check free GPU memory and compare per-pass timings with `?debug` and `window.particleStats`. Shared GPU memory can make full-resolution blending much slower. Bloom starts at quarter resolution on 4K frames.

For long 4K captures in Playwright, stream each frame to the encoder as a binary `Blob`. Each raw frame takes about 32 MiB. Close each `VideoFrame` after copying and use `page.requestGC()` every 20 frames to avoid exhausting Chrome's blob storage.

## 5. Reference project

`examples/reference` is a full website and an installation, made from the template. Both pages use one scene.

```sh
pnpm reference                               # builds the kit, then starts Vite
pnpm --filter reference capture              # fallback film and poster, needs ffmpeg
pnpm --filter reference test:browser         # tiers, layout, sensor, device loss, watchdog
pnpm --filter reference soak 72 3840x2160    # hours and size. Writes soak.csv
```

| Page | Queries |
|---|---|
| `/` | `?debug` settings panel, `?capture` fixed steps |
| `/installation.html` | `?size=3840x2160`, `?idle=60` seconds, `?ws=ws://localhost:8080` |

The sensor sends `{"x": 0.2, "y": -0.5}` as JSON, from -1 to 1. Start the installation browser with `chrome --kiosk <url>` from a service that restarts it.

## 6. Start a new project

The kit is not on npm yet (M07). Until then, scaffold from this repo and link the local kit. Run this from the repo root, after `pnpm build`:

```sh
node packages/create-hephaestos/index.mjs ../my-scene --kit "link:$PWD/packages/kit"
cd ../my-scene
pnpm install
pnpm dev
```

The `--kit` path must be absolute and native to your OS:

- PowerShell: `--kit "link:$((Get-Location).Path)/packages/kit"`
- Git Bash: `--kit "link:$(pwd -W)/packages/kit"` (plain `$PWD` gives `/c/...`, which pnpm cannot resolve)

After the M07 publish, this becomes:

```sh
pnpm create hephaestos my-scene
```

The new project contains:

- `scene.json`: graph nodes, stages and settings.
- `scene.ts`: step implementations.
- `shaders/`: WGSL files.
- `main.ts`: mounts the scene. Add `?debug` to the URL for the debug panel.
- `AGENTS.md` and `.claude/skills/`: project brief, rules and the `gpu-gems` and `shader-craft` skills for coding agents.
- `pnpm capture`: renders `public/capture.mp4` and `public/poster.png` (the WebGPU fallback). Needs `ffmpeg`.

## 7. Release

1. Add a change note with `pnpm changeset`, then run `pnpm changeset version`. Both packages always get the same version.
2. Commit, then sign in with `npm login`. The account must own the `@hephaestos` scope.
3. Run `pnpm release`. It builds, tests and publishes.

Module documentation is in `packages/kit/docs/`. `pnpm test` compiles each example.
