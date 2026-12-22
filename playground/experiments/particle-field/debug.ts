import { configure, sampleCurve, type ControlSchema, type FolderHandle } from "hephaestos-core/debug";
import { applyLook, curve, download, looks, settings, state, togglePlayback, type Look } from "./controls";

type Key = keyof typeof settings & string;
const number = (label: string, min: number, max: number, step: number, unit?: string): ControlSchema =>
  ({ type: "number", label, min, max, step, unit });
const color = (label: string): ControlSchema => ({ type: "color", label });

const groups: [string, [Key, ControlSchema][]][] = [
  ["Transition", [
    ["easing", { type: "curve", mode: "bezier", label: "Easing" }],
    ["duration", number("Duration", 0.3, 8, 0.05, "s")],
  ]],
  ["Globe", [
    ["spin", number("Auto spin", 0, 0.6, 0.001, "rad/s")],
    ["drag", number("Drag speed", 0.2, 5, 0.05)],
    ["inertia", number("Rotation inertia", 0, 3, 0.05, "s")],
    ["fresnel", number("Fresnel strength", 0, 4, 0.01)],
    ["fresnelColor", color("Fresnel color")],
  ]],
  ["Color", [
    ["cool", color("Shadows")],
    ["warm", color("Midtones")],
    ["light", color("Highlights")],
    ["exposure", number("Exposure", 0.2, 3, 0.01)],
    ["bloom", number("Bloom", 0, 1.5, 0.01)],
  ]],
  ["Lens", [
    ["focus", number("Focus", -1, 1, 0.01)],
    ["aperture", number("Aperture", 0, 2, 0.01)],
  ]],
  ["Field", [
    ["flow", number("Flow speed", 0, 3, 0.01)],
    ["stir", number("Cursor stir", 0, 3, 0.01)],
    ["lattice", number("Lattice", 0, 1.5, 0.01)],
  ]],
];

export default configure({
  title: "Particle field",
  collapsed: true,
  setup(panel) {
    curve.ease = (t) => sampleCurve(settings.easing, t);
    const redraw = () => void state.revision++;
    const bind = (folder: FolderHandle, key: Key, schema: ControlSchema) =>
      folder.bind(settings, key, { ...schema, onChange: redraw } as ControlSchema);
    panel.bind(settings, "look", {
      type: "segmented", label: "Look", options: Object.keys(looks),
      onChange: (name: Look) => { applyLook(name); panel.refresh(); },
    });
    for (const [title, controls] of groups) {
      const folder = panel.folder(title, { expanded: title === "Transition" || title === "Globe" });
      for (const [key, schema] of controls) bind(folder, key, schema);
    }
    panel.buttons([
      { label: "Play / pause", onClick: togglePlayback, title: "P" },
      { label: "Save 4K", variant: "accent", onClick: () => void download().catch(console.error), title: "3840 × 2160 PNG without the controls" },
    ]);
  },
});
