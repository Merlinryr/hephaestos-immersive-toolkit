# graph

`hephaestos-core/graph` reads `scene.json`. The file holds the step order, the switches, the time scales and all settings. A step name that does not match the code throws an error.

```ts
import { parseGraph } from "hephaestos-core/graph";

const graph = parseGraph({
  version: 1,
  nodes: [
    { name: "time", type: "Clock", timeScale: 1 },
    { name: "main", type: "Renderer", clock: "time", stages: {
      draw: [{ name: "Shade" }, { name: "Bloom", after: ["Shade"] }, { name: "Grade", after: ["Bloom"] }],
    } },
  ],
  output: "main",
  degrade: ["Bloom"],
  settings: { exposure: 1 },
}, ["Shade", "Bloom", "Grade"]);

for (const { name, timeScale } of graph.stages.draw) {
  switch (name) {
    case "Shade": console.log("draw the scene", timeScale); break;
    case "Bloom": break;
    case "Grade": break;
  }
}
graph.setEnabled("Bloom", false);
```

- `stages`: the steps that are on, in order. Read it each frame, because `setEnabled` replaces it.
- `settings`: one live object. The debug panel edits it.
- `degrade`: steps that the shell turns off when frames stay slow. The first name goes first.
- `after`: names that must come earlier in the same stage.
- `{ "type": "Group", "children": [] }`: gives `enabled`, `timeScale` and `clock` to its children.
- `toJSON()`: the current file, with your edits.
