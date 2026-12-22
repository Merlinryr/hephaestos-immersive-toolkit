# preload

`@hephaestos/kit/preload` adds the progress of many loads into one value.

```ts
import { createPreloader, fetchWithProgress } from "@hephaestos/kit/preload";

const preloader = createPreloader();
const stop = preloader.onProgress(({ ratio }) => {
  document.title = `${Math.round(ratio * 100)}%`;
});
const mesh = preloader.track("mesh", (report) => fetchWithProgress("/mesh.bin", report), 3);
const image = preloader.track("image", (report) => fetchWithProgress("/image.ktx2", report));

await preloader.done;
stop();
console.log((await mesh).byteLength, (await image).byteLength);
```

- `track(name, task, weight)`: returns the promise of the task. A larger weight counts for more of the total.
- `done`: resolves when all tasks end. It rejects when one task fails.
- Start all tasks before you wait for `done`.
