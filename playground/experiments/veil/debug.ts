import { configure, type ControlSchema } from "@hephaestos/kit/debug";
import { exportConfig, save, settings, state, togglePlayback, toggleVeil } from "./controls";

type Controls = Partial<Record<keyof typeof settings, ControlSchema>>;

const num = (label: string, min: number, max: number, step: number, unit?: string): ControlSchema =>
  ({ type: "number", label, min, max, step, unit });
const gain = (label: string, max = 3) => num(label, 0, max, 0.01);
const vortex = (label: string): ControlSchema => ({
  type: "vec4", label, min: [-2, -2, 0.02, -6], max: [2, 2, 1, 6], step: 0.001, labels: ["X", "Y", "R", "T"],
  hint: "Centre X, centre Y, radius, twist",
});

export default configure({
  title: "The Veil",
  collapsed: true,
  setup(panel) {
    function bind(title: string, controls: Controls, expanded = false) {
      const folder = panel.folder(title, { expanded });
      for (const key of Object.keys(controls) as (keyof typeof settings)[]) {
        folder.bind(settings, key, { ...controls[key]!, onChange: () => void state.revision++ });
      }
    }
    bind("Veil placement", {
      position: { type: "vec2", label: "Position (m)", min: -3, max: 3, step: 0.01, pad: true },
      distance: { type: "number", label: "Depth", min: 0.5, max: 40, step: 0.01, unit: "m", scale: "log" },
      scale: { type: "number", label: "Scale", min: 0.1, max: 20, step: 0.01, scale: "log" },
      rotation: num("Rotation", -180, 180, 0.5, "°"),
    }, true);
    bind("Veil coverage", {
      strength: gain("Coverage", 1),
      opening: { type: "vec2", label: "Opening centre", min: -2, max: 2, step: 0.001, pad: true },
      openingStretch: { type: "vec2", label: "Opening squeeze", min: 0.1, max: 4, step: 0.01 },
      openingEdge: { type: "range", label: "Opening edge", min: -0.5, max: 2, step: 0.001, precision: 3, minGap: 0.001 },
      openingFilm: num("Film in opening", 0, 1, 0.001),
      hem: { type: "range", label: "Lower hem", min: -3, max: 2, step: 0.001, precision: 3, minGap: 0.001 },
      raggedness: gain("Edge raggedness", 5),
    }, true);
    bind("Veil folds", {
      mutation: gain("Mutation speed"),
      warp: gain("Warp"),
      reliefBroad: gain("Broad relief", 5),
      reliefMedium: gain("Medium relief", 5),
      reliefFine: gain("Fine relief", 5),
      churn: gain("Vortex churn", 5),
      vortexA: vortex("Vortex A"),
      vortexB: vortex("Vortex B"),
      vortexC: vortex("Vortex C"),
    }, true);
    bind("Veil fluid", {
      distortion: gain("Distortion"),
      fluidRadius: num("Pointer radius", 0.01, 0.3, 0.001),
      fluidCurl: num("Swirl", 0, 50, 0.1),
      fluidFade: gain("Fade", 5),
    }, true);
    bind("Veil film", {
      thickness: num("Thickness", 120, 920, 1, "nm"),
      variation: gain("Thickness variation"),
      filmIndex: num("Film index", 1.1, 2.5, 0.01),
      medium: num("Medium index", 1, 1.33, 0.001),
      reflectivity: gain("Reflectivity"),
      milkiness: gain("Milkiness", 1),
      dispersion: num("Dispersion", 0, 1, 0.001),
      maxRefraction: num("Refraction limit", 0, 0.3, 0.001),
    }, true);
    bind("Veil reflections", {
      sky: gain("Sky", 5),
      sheen: gain("Sheen", 5),
      silver: gain("Silver light", 5),
      gold: gain("Gold light", 5),
      rim: gain("Sun rim", 5),
    });
    bind("Meadow", {
      flowers: gain("Flower density", 1),
      flowerSize: num("Bloom size", 0.25, 2, 0.01),
      pollen: gain("Airborne seeds"),
      gusts: gain("Gust strength", 1.5),
      wind: gain("Wind speed"),
      sway: gain("Sway"),
      grassHeight: gain("Blade height"),
      grassWidth: gain("Blade width", 5),
      sunlight: gain("Blade sunlight", 5),
      haze: gain("Haze", 10),
    });
    bind("Camera", {
      handheld: gain("Handheld motion", 2),
      focus: { type: "number", label: "Focus distance", min: 0.5, max: 65, step: 0.1, unit: "m", scale: "log" },
      aperture: num("F-stop", 1.4, 16, 0.1),
      exposure: num("Exposure", 0.15, 3, 0.01),
    });
    bind("Grade", {
      bloom: num("Bloom", 0, 0.35, 0.001),
      bloomThreshold: gain("Bloom threshold", 5),
      bloomKnee: gain("Bloom knee", 2),
      bloomRadius: gain("Bloom radius"),
      saturation: gain("Saturation", 2),
      vignette: gain("Vignette", 1),
      grain: num("Grain", 0, 0.2, 0.001),
    });
    panel.buttons([
      { label: "Play / pause", onClick: togglePlayback, title: "P" },
      { label: "Veil", onClick: toggleVeil, title: "V" },
      { label: "Export JSON", onClick: exportConfig, title: "Download the current settings" },
      { label: "Save 4K", variant: "accent", onClick: () => void save(), title: "3840 × 2160 PNG" },
    ]);
  },
});
