import { configure, type ControlSchema } from "hephaestos-core/debug";
import { look, material } from "./settings";

const num = (label: string, min: number, max: number, step: number, unit?: string): ControlSchema =>
  ({ type: "number", label, min, max, step, unit });
const gain = (label: string, max = 3) => num(label, 0, max, 0.01);

export default configure({
  title: "SilPOM",
  collapsed: true,
  setup(panel) {
    function bind<T extends Record<string, unknown>>(title: string, target: T, controls: Partial<Record<keyof T & string, ControlSchema>>, expanded = false) {
      const folder = panel.folder(title, { expanded });
      for (const key of Object.keys(controls) as (keyof T & string)[]) folder.bind(target, key, controls[key]);
    }
    bind("Inspect", look, {
      view: {
        type: "select", label: "View", hint: "Step count: blue is 0, red is 128 or more, shadow ray included",
        options: { Shaded: 0, Normals: 1, Height: 2, Occlusion: 3, "Sun shadow": 4, "Step count": 5 },
      },
      depth: num("Depth", 0.01, 0.2, 0.001),
    }, true);
    bind("SilPOM", look, {
      maxSteps: { ...num("Step limit", 8, 500, 1), hint: "Per ray" },
      shadowLevel: { ...num("Shadow LOD", 0, 5, 1), hint: "Pyramid levels above the view ray. 0 is exact and slow" },
    }, true);
    bind("Regular POM", look, {
      pomSteps: { type: "range", label: "Steps", min: 4, max: 256, step: 1, hint: "Facing the camera, at grazing angles" },
      pomShadowSteps: { ...num("Shadows", 1, 128, 1), hint: "Steps of the shadow ray" },
    }, true);
    bind("Stones", material, {
      moss: num("Moss cover", -1, 0.8, 0.01),
      joint: num("Joint width", 0, 0.15, 0.001),
      wear: num("Edge wear", 0.03, 0.4, 0.001),
      irregularity: gain("Irregularity", 1.6),
      pits: gain("Pits", 1),
    }, true);
    bind("Light", look, {
      azimuth: num("Sun azimuth", -180, 180, 1, "°"),
      elevation: num("Sun height", -20, 85, 1, "°"),
      sunlight: gain("Sunlight"),
      sunSize: { ...num("Sun size", 0, 6, 0.01, "°"), hint: "Larger is softer" },
      rim: gain("Rim light"),
      sky: gain("Sky light"),
    });
    bind("Image", look, {
      roughness: num("Roughness", 0.3, 1.5, 0.01),
      exposure: num("Exposure", 0.2, 4, 0.01),
      saturation: gain("Saturation", 2),
    });
  },
});
