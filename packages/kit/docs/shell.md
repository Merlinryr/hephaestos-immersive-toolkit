# shell

`@hephaestos/kit/shell` starts WebGPU on an element, runs the frame loop and cleans up. It also chooses the fallback tier.

```ts
import { mount } from "@hephaestos/kit/shell";

const handle = mount(document.querySelector<HTMLElement>("#app")!, ({ device, context }) => ({
  draw(_dt, time) {
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginRenderPass({
      colorAttachments: [{
        view: context.getCurrentTexture().createView(),
        clearValue: [0.5 + 0.5 * Math.sin(time), 0.2, 0.1, 1],
        loadOp: "clear",
        storeOp: "store",
      }],
    });
    pass.end();
    device.queue.submit([encoder.finish()]);
  },
}));

// later, for example on a route change
handle.destroy();
```

## Scene context

The scene function runs once for each GPU device. It runs again after a device loss.

- `device`, `context`, `canvas`, `format`: the WebGPU objects.
- `signal`: aborts when this device session ends. Give it to every listener.
- `own(fn)`: adds a cleanup function. Cleanups run in reverse order.
- `shader(code, label)`: creates a shader module and sends compile errors to `onError`.
- `setGraph(graph)`: gives the [graph](graph.md) to the quality steps and the debug panel.
- `setPassTimings(timings)`: sends GPU times to the debug panel.

## Options

| Option | Default | Effect |
|---|---|---|
| `finePixels`, `coarsePixels` | 1.85e6, 0.95e6 | Pixel budget for mouse and for touch devices |
| `adaptive` | `true` | `false` turns off the automatic quality steps |
| `size` | none | Fixed canvas size `[width, height]`. Ignores the budget and the resolution steps |
| `maxDelta` | 0.1 | Longest time step in seconds |
| `maxPending` | 2 | Frames the GPU can have in its queue |
| `maxRetries` | 2 | New starts after a device loss, before the fallback tier. Use `Infinity` for installations |
| `webgl2` | none | Tier B. Draws the scene with WebGL2 and runs its own loop |
| `fallback` | a message | Tier C text. Use `""` when the page shows its own video |
| `debug` | none | Loads the [debug panel](debug.md) when the URL has `?debug` |
| `capture` | from the URL | Fixed steps of 1/60 s. `?capture` turns it on |

## Status and tiers

The element sends a `hephaestos:status` event for each change. `data-status` and `data-tier` hold the same values.

- Status: `loading`, `running`, `degraded`, `lost`, `fallback`.
- Tier: `A` is WebGPU, `B` is WebGL2, `C` is the video or poster of the page.

```ts
import type { StatusDetail } from "@hephaestos/kit/shell";

document.addEventListener("hephaestos:status", (e) => {
  const { status, tier, error } = (e as CustomEvent<StatusDetail>).detail;
  document.body.dataset.tier = tier;
  if (error) console.error(status, error.message);
});
```

## Capture

With `?capture` the loop does not run. Each `await capture.frame()` on `globalThis` draws one frame, so a script can write the same video each time.

The shell destroys the scene on `pagehide`. Reload when `pageshow` reports `persisted`.
