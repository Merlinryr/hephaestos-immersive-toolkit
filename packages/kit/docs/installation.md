# installation

`@hephaestos/kit/installation` holds what an unattended screen needs: idle detection, a watchdog and a socket for sensors.

```ts
import { pointer } from "@hephaestos/kit/input";
import { presence, socket, watchdog } from "@hephaestos/kit/installation";
import { mount, type Scene, type SceneContext } from "@hephaestos/kit/shell";

declare const create: (ctx: SceneContext, input: { x: number; y: number }) => Promise<Scene>;

const stage = document.querySelector<HTMLElement>("#stage")!;
const { signal } = new AbortController();
const visitor = pointer(stage, signal);
const people = presence(signal, {
  after: 60_000,
  onChange: (state) => (document.body.dataset.presence = state),
});

socket("ws://localhost:8080", (data) => {
  const { x, y } = (data ?? {}) as { x?: unknown; y?: unknown };
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  Object.assign(visitor, { x, y });
  people.wake();
}, signal);

const handle = mount(stage, (ctx) => create(ctx, visitor), {
  size: [3840, 2160],
  adaptive: false,
  maxRetries: Infinity,
});
watchdog(handle, signal, { timeout: 30_000 });
```

- `presence`: starts in `attract`. Pointer, wheel and key events change it to `active`. It goes back after `after` milliseconds. Call `wake()` for each sensor event.
- `watchdog`: reloads the page when `handle.time` stops for `timeout` milliseconds. This includes a scene that ended in the fallback tier. It does not reload while the page is hidden or the server does not answer.
- `socket`: reads JSON from a WebSocket and connects again after a loss. Messages come from outside, so check each value.

A browser cannot receive OSC, because OSC uses UDP. Run a bridge on the computer that receives OSC and sends JSON to a WebSocket.

The watchdog runs in the page. It cannot restart a browser that crashed or a tab that is blocked. Start the browser from a service that restarts it, for example with `chrome --kiosk <url>`.
