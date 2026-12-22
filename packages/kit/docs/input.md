# input

`@hephaestos/kit/input` reads the pointer and the keyboard, and moves a camera.

```ts
import { keyboard, orbit, pointer } from "@hephaestos/kit/input";
import type { SceneContext } from "@hephaestos/kit/shell";

export function scene({ canvas, signal }: SceneContext) {
  const mouse = pointer(canvas, signal);
  const keys = keyboard(canvas, signal);
  const control = orbit(mouse, { distance: 4 });
  return {
    draw(dt: number) {
      mouse.update(dt);
      control.update(dt);
      const { eye, target } = control.camera;
      if (keys.has("Space")) console.log(eye, target);
    },
  };
}
```

- `pointer`: `x` and `y` go from -1 to 1, with `y` down. `px` and `py` are CSS pixels. `vx` and `vy` need `update(dt)` each frame. `press` is `up` or `down`.
- `orbit`: drag to turn. `parallax`: the eye follows the pointer. `drift`: the eye moves alone.
- `parallax` and `drift` obey `prefers-reduced-motion`.
- `damp(current, target, lambda, dt)`: smoothing that does not depend on the frame rate.
- `pointer` captures the pointer on press. Put it on the canvas, not on an element that contains links.

For sensors and other hardware, see [installation](installation.md).
