# sim

The simulations have the same form as the [passes](passes.md). Import each one by its path.

```ts
import { pointer } from "hephaestos-core/input";
import type { SceneContext } from "hephaestos-core/shell";
import { createFluid } from "hephaestos-core/sim/fluid";
import { createParticles } from "hephaestos-core/sim/particles";

export function smoke({ device, canvas, signal, own }: SceneContext) {
  const mouse = pointer(canvas, signal);
  const fluid = createFluid(device, { scale: 0.25 });
  const particles = createParticles(device, { capacity: 20_000, fluid });
  own(() => { fluid.destroy(); particles.destroy(); });
  return {
    resize(w: number, h: number) { fluid.resize(w, h); particles.resize(w, h); },
    encode(encoder: GPUCommandEncoder, scene: GPUTextureView, target: GPUTextureView, dt: number) {
      mouse.update(dt);
      fluid.encode(encoder, scene, undefined, { dt, pointer: mouse });
      particles.encode(encoder, scene, target, { dt });
    },
  };
}
```

- `sim/fluid`: a 2D fluid that the pointer moves. Read `velocityView` and `dyeView`, or give a target to `encode`.
- `sim/particles`: 2D particles in screen space. `emitter` and `gravity` use 0-1 coordinates with `y` down.
- To push grass or cloth, stretch a small fluid over the ground, add a splat where the pointer meets it, and read `velocityView` in the vertex shader. See `playground/experiments/styles`.
- Both have a live `settings` object. `timeScale` comes from the [graph](graph.md) step.
