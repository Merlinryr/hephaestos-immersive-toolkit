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
| `experiments/scroll/` | Scroll-linked and inline canvases, input | |
| `experiments/passes/` | Post passes and simulations | `?pass=mipchain\|bloom\|grade\|taa\|shadow\|fog\|fog-volumetric\|fluid\|particles\|light-chain`, `?debug` timings |
| `experiments/production/` | Adaptive quality, fallbacks, device loss | `?debug`, `?lose`, `?nogpu`, `?nogpu&nogl`, `?load=N`; press `L` for GPU load |
| `experiments/assets/` | Asset loader checks | `?run` runs the checks and prints results |
| `experiments/handover/` | Canvas hand-over on one shared device | |
| `experiments/lifetime/` | Mount/destroy leak check | |

To add an experiment: create `playground/experiments/<name>/index.html` and `<name>.ts` next to it, add `<name>` to `pages` in `playground/vite.config.ts`, and add a card to `playground/index.html`. Shaders shared by pages stay in `playground/shaders/`. Test scripts, `capture.mjs` and goldens live in `playground/test/`.

## 4. Automated checks

```sh
pnpm test                                   # unit tests (all packages)
pnpm size                                   # bundle size budgets
pnpm play:build                             # type-check + production build of the playground
pnpm --filter playground test:production    # M04, real Chrome WebGPU
pnpm --filter playground test:assets        # M05, real Chrome WebGPU
pnpm --filter playground test:passes        # M06 goldens and pass timings
```

The browser tests need `pnpm play:build` first. They use your installed Chrome through `playwright-core`.

## 5. Start a new project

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
- `pnpm capture`: renders `public/capture.mp4` and `public/poster.png` (the WebGPU fallback). Needs `ffmpeg`.
