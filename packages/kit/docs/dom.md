# dom

`hephaestos-core/dom` gives the position of page elements in canvas space, so 3D content can follow the layout.

```ts
import { track } from "hephaestos-core/dom";
import type { SceneContext } from "hephaestos-core/shell";

export function scene({ canvas, signal }: SceneContext) {
  const slots = track([...document.querySelectorAll(".slot")], canvas, signal);
  return {
    draw() {
      const [slot] = slots.update();
      if (!slot?.visible) return;
      const { cx, cy, w, h } = slot.view;
      console.log("place the object", cx, cy, w, h, "scroll", slot.progress);
    },
  };
}
```

- `view`: the rectangle in clip space, from -1 to 1 with `y` up.
- `progress`: 0 when the element enters at the bottom of the window, 1 when it leaves at the top.
- `visible`: `false` when the element is outside the canvas.
- `viewport(signal, onChange)`: reports window size and pixel ratio changes.

`update()` reads the layout. Call it one time per frame, before you write styles.
