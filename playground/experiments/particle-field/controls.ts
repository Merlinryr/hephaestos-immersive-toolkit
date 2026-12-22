import { hexToRgba, uniformBlock } from "hephaestos-core/utils";

const el = (id: string) => document.getElementById(id)!;
const controls = el("controls");
const params = new URLSearchParams(location.search);
const hidden = params.has("capture") || params.has("clean");

type Mode = "free" | "earth";
export const looks = {
  copper: { cool: "#1fc5cb", warm: "#ff6725", light: "#fff2b6", fresnelColor: "#1fc5cb", aperture: 1, bloom: 0.38, lattice: 0.86 },
  silver: { cool: "#767681", warm: "#bab1ad", light: "#fff4ea", fresnelColor: "#767681", aperture: 1.68, bloom: 0.29, lattice: 0 },
};
export type Look = keyof typeof looks;
const look: Look = params.get("look") === "silver" ? "silver" : "copper";

export const settings = {
  look,
  ...looks[look],
  exposure: 1,
  focus: 0,
  fresnel: 1,
  stir: 1,
  flow: 1,
  spin: 0.078,
  drag: 1.65,
  inertia: 0.6,
  duration: 2.78,
  easing: [0, 0, 1, 1] as [number, number, number, number],
};
export const curve = { ease: (t: number) => t };

export const uniforms = uniformBlock([
  "width", "height", "time", "dt", "phase", "yaw", "pitch", "aperture",
  "x", "y", "vx", "vy", "coolR", "coolG", "coolB", "bloom",
  "warmR", "warmG", "warmB", "press", "lightR", "lightG", "lightB", "focus",
  "lattice", "fresnel", "stir", "exposure", "fresnelColorR", "fresnelColorG", "fresnelColorB",
]);
export const state: { mode: Mode; playback: "paused" | "playing"; revision: number } = {
  mode: params.get("mode") === "earth" ? "earth" : "free",
  playback: matchMedia("(prefers-reduced-motion: reduce)").matches && !params.has("capture") ? "paused" : "playing",
  revision: 0,
};

export function applySettings() {
  for (const id of ["cool", "warm", "light", "fresnelColor"] as const) {
    uniforms.data.set(hexToRgba(settings[id]).slice(0, 3), uniforms.offset[id + "R"]);
  }
  for (const id of ["aperture", "bloom", "focus", "lattice", "fresnel", "stir", "exposure"] as const) uniforms.set(id, settings[id]);
}

export function applyLook(name: Look) {
  Object.assign(settings, looks[name]);
  state.revision++;
}

function select(mode: Mode) {
  state.mode = mode;
  state.revision++;
  for (const id of ["free", "earth"]) el(id).setAttribute("aria-pressed", String(mode === id));
}

export function togglePlayback() {
  state.playback = state.playback === "paused" ? "playing" : "paused";
  state.revision++;
}

function fullscreen() {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen();
}

el("free").onclick = () => select("free");
el("earth").onclick = () => select("earth");
el("screen").hidden = !document.fullscreenEnabled;
el("screen").onclick = fullscreen;

window.addEventListener("keydown", (e) => {
  if (e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement) return;
  if (e.code === "Space" && (!(e.target instanceof HTMLButtonElement) || e.target.hasAttribute("aria-pressed"))) {
    e.preventDefault();
    select(state.mode === "free" ? "earth" : "free");
  }
  if (e.code === "KeyP") togglePlayback();
  if (e.code === "KeyF" && document.fullscreenEnabled) fullscreen();
  if (e.code === "KeyH") controls.hidden = !controls.hidden;
});

select(state.mode);

export function status(value: string) {
  controls.hidden = hidden || value !== "running";
  el("status").hidden = value === "running" || value === "fallback";
  if (value === "lost") el("status").textContent = "Restoring the field…";
}

export const still: { render?: () => Promise<Blob> } = {};

export async function download() {
  if (!still.render) return;
  const blob = still.render();
  const link = document.createElement("a");
  link.download = "particle-" + state.mode + "-4k.png";
  link.href = URL.createObjectURL(await blob);
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
