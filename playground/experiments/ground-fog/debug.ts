import { configure, type ControlSchema } from "hephaestos-core/debug";
import { look } from "./settings";

const num = (label: string, min: number, max: number, step: number, hint?: string): ControlSchema =>
  ({ type: "number", label, min, max, step, hint });

export default configure({
  title: "Ground fog",
  collapsed: true,
  setup(panel) {
    function bind(title: string, controls: Partial<Record<keyof typeof look, ControlSchema>>, expanded = true) {
      const folder = panel.folder(title, { expanded });
      for (const key of Object.keys(controls) as (keyof typeof look)[]) folder.bind(look, key, controls[key]);
    }
    bind("Plane", {
      view: { type: "select", label: "View", options: { Shaded: 0, Height: 1, Flow: 2, Texture: 3 } },
      displace: num("Vertex displacement", 0, 1, 0.01, "0 is a flat plane"),
      warp: num("Texture displacement", 0, 2, 0.01, "0 keeps the texture still in the flow"),
      level: num("Fog level", 0.1, 1.6, 0.01),
      density: num("Density", 0, 10, 0.01),
      taps: num("Depth taps", 1, 32, 1, "Samples behind the plane for each pixel"),
    });
    bind("Texture", {
      relief: num("Relief", 0, 1, 0.01),
      scale: num("Scale", 0.1, 3, 0.01),
      drift: num("Drift", 0, 1, 0.01),
    });
    bind("Fluid", {
      push: num("Step push", 0, 10, 0.01),
      lift: num("Jump push", 0, 6, 0.01),
      swirl: num("Swirl", 0, 40, 0.1),
      drag: num("Drag", 0, 5, 0.01),
      reach: num("Ridge reach", 0.2, 3, 0.01, "Distance over which a push piles up the fog"),
      leveling: num("Leveling", 0, 3, 0.01, "How fast high fog flows into holes"),
      refill: num("Refill", 0, 2, 0.01, "How fast the fog goes back to its rest level"),
    });
    bind("Light", {
      lamps: num("Lamps", 0, 4, 0.01),
      lampSpeed: num("Lamp speed", 0, 3, 0.01, "Radians per second"),
      sunlight: num("Sunlight", 0, 2, 0.01),
      sky: num("Sky light", 0, 2, 0.01),
      azimuth: num("Sun azimuth", 0, 360, 1),
      elevation: num("Sun height", 5, 85, 1),
      exposure: num("Exposure", 0.2, 4, 0.01),
    });
  },
});
