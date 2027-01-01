# Setup

## 1. Requirements

- Node.js 22 or newer.
- pnpm 12. Run `corepack enable` once. Corepack reads the version from `package.json`.
- Chrome or Edge with WebGPU. Safari and Firefox fall back to tier B or C.
- Optional: `ffmpeg` on `PATH`, for `capture` (fallback video and poster).

## 2. Install

```sh
pnpm install
pnpm build          # builds hephaestos-core into packages/kit/dist
```

The playground and new projects import the kit from `dist`. After you change kit source, run `pnpm build` again, or keep a watcher open:

```sh
pnpm --filter hephaestos-core exec tsc -p . --watch
```

## 3. Test experiments in the playground

```sh
pnpm play           # builds the kit, then starts Vite
```

Open the URL that Vite prints (usually http://localhost:5173). The home page is a gallery. Each card opens one experiment. Use the browser back button to return.

To test on a phone or another device:

```sh
pnpm play:tunnel    # production build behind a temporary public link + QR code
```

This opens an SSH tunnel through [localhost.run](https://localhost.run/docs/). It needs `ssh`, but no account. The free link is slowed when the service is busy, and it changes from time to time: the command then prints a new QR code. The link uses HTTPS, which WebGPU requires. There is no hot reload: after you save a playground file, reload the page on the device. Anyone with the link can open the playground, so stop the command (Ctrl+C) when you finish.

| Page | What it shows | Useful queries |
|---|---|---|
| `experiments/studio/` | Template scene (graph, shaders, `scene.json`) | `?debug` debug panel |
| `experiments/particle-field/` | 3D particle field and land-only Earth | Space switches modes. Move to stir, drag to turn Earth. P pauses, F toggles fullscreen, H hides the controls. `?debug` opens every parameter, Save 4K included. |
| `experiments/ground-fog/` | Fake volumetric ground fog: one plane, its vertices and texture moved by a 2D fluid | WASD, ZQSD or arrows move, Shift runs, Space jumps, drag to look, scroll to zoom. `?debug` opens the panel: views (height, flow, texture), plane, texture, fluid and light. |
| `experiments/silpom/` | POM and silhouette POM side by side, procedural 4K material | Drag the divider to compare, drag the shape to turn it, scroll to zoom. `?debug` opens the panel: inspection views (normals, height, occlusion, shadow, step count), the steps of both techniques, stones, moss, light and GPU time. `?reference` replaces SilPOM with a slow brute-force march. |
| `experiments/scroll/` | Scroll-linked and inline canvases, input | |
| `experiments/styles/` | An automatic show: one garden in three looks, from the same passes | `?style=natural`, `painted` or `cel` holds one look. `?debug` shows GPU times |

To add an experiment: create `playground/experiments/<name>/index.html` and `<name>.ts` next to it, add `<name>` to `pages` in `playground/vite.config.ts`, add a 640 × 360 thumbnail to `playground/thumbs/`, and add a card to `playground/index.html`. Shaders shared by pages stay in `playground/shaders/`. Test scripts and `capture.mjs` live in `playground/test/`.

## 4. Automated checks

```sh
pnpm test                                   # unit tests (all packages)
pnpm size                                   # bundle size budgets
pnpm play:build                             # type-check + production build of the playground
pnpm --filter playground test:studio        # debug panel, real Chrome WebGPU
pnpm --filter playground test:styles        # every style compiles and gives its own picture
pnpm --filter playground test:silpom       # SilPOM against a brute-force march, and the divider
pnpm --filter playground test:ground-fog   # the player stays in the level, pushes the fog, and the fog comes back
pnpm --filter playground test:particle-field # WebGPU rendering, morph, cursor, controls and 4K PNG
pnpm --filter playground test:particle-field --bench # 4K live playback, needs an 80 Hz or faster display
```

The browser tests need `pnpm play:build` first. They use your installed Chrome through `playwright-core`.

The particle field runs at the display pixel ratio up to 8.29 MP. The color button opens the Copper and Silver looks, three color stops, focus, aperture, bloom and lattice controls. **Save 4K** renders a clean 3840 × 2160 PNG. **Export JSON** in the debug panel downloads the current settings. Press `1` or `2` (or `Space`) to switch between the free field and the globe. Use `?mode=earth`, `?look=silver` or `?clean` to set the initial view. The globe returns to the free field after 30 s without input. Use `?idle=<seconds>` to change this delay.

Measure live playback with `--bench`. The kit's `?capture` mode steps at a fixed 1/60 s and waits for the GPU. If 4K slows down, check free GPU memory and compare per-pass timings with `?debug` and `window.particleStats`. Shared GPU memory can make full-resolution blending much slower. Bloom starts at quarter resolution on 4K frames.

For long 4K captures in Playwright, stream each frame to the encoder as a binary `Blob`. Each raw frame takes about 32 MiB. Close each `VideoFrame` after copying and use `page.requestGC()` every 20 frames to avoid exhausting Chrome's blob storage.

## 5. Showcase site

`site` is the one-screen page that presents Hephaestos. Its 3D ring is the logo.

```sh
pnpm site                                    # builds the kit, then starts Vite
pnpm --filter site logo                      # writes public/logo.svg
pnpm --filter site test:browser              # WebGPU, SVG fallback, copy button, no scroll
```

`ring.ts` holds the shape for the 3D ring and for the SVG. After you change it, run `logo` again. Add `?debug` to the URL for the settings panel.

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
- `AGENTS.md` and `.claude/skills/`: project brief, rules, and the `hephaestos-workflow`, `gpu-gems`, `shader-craft`, and `graphics-glossary` skills (source of truth: `packages/kit/skills/`).
- `pnpm capture`: renders `public/capture.mp4` and `public/poster.png` (the WebGPU fallback). Needs `ffmpeg`.

## 7. Release

1. Add a change note with `pnpm changeset`, then run `pnpm changeset version`. Both packages always get the same version.
2. Commit, then sign in with `npm login`.
3. Run `pnpm release`. It builds, tests and publishes.

Module documentation is in `packages/kit/docs/`. `pnpm test` compiles each example.
