# debug

`@hephaestos/kit/debug` shows a panel with the settings, the steps, the frame time and the tier. It can also export `scene.json`.

Load it with a dynamic import, so it never enters the main bundle. The shell opens it only when the URL has `?debug`.

```ts
import { mount, type Scene, type SceneContext } from "@hephaestos/kit/shell";

declare const create: (ctx: SceneContext) => Promise<Scene>;

mount(document.querySelector<HTMLElement>("#app")!, create, {
  debug: async () => (await import("@hephaestos/kit/debug")).configure({
    title: "My scene",
    schema: { exposure: { type: "number", min: 0, max: 4 } },
  }),
});
```

- With no options, use `debug: () => import("@hephaestos/kit/debug")`.
- The panel finds a control for each value in `settings`. `schema` replaces that choice.
- The panel needs `ctx.setGraph(graph)` in the scene. See [graph](graph.md).
- `createPanel(options)` makes a panel with no shell.
