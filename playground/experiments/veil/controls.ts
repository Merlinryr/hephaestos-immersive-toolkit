import type { Uniform } from "hephaestos-core/utils";

export const search = new URLSearchParams(location.search);
export const settings = {
  position: [0, 0], distance: 31.57855, scale: 13.888487, rotation: 0,
  strength: 0.29, opening: [0.086, 0.074], openingStretch: [0.92, 1.14], openingEdge: [0.185, 0.47], openingFilm: 0.065,
  hem: [-0.36, 0.066], raggedness: 1,
  mutation: 1.5, warp: 0.43, reliefBroad: 0.75, reliefMedium: 0.94, reliefFine: 0.38, churn: 1,
  vortexA: [-0.432, 0.029, 0.15, 2.45], vortexB: [0.49, 0.078, 0.13, -2.35], vortexC: [-0.08, 0.34, 0.153, -1.22],
  distortion: 1.21, fluidRadius: 0.086, fluidCurl: 7.5, fluidFade: 3.73,
  thickness: 311, variation: 1.28, filmIndex: 1.91, medium: 1.253,
  reflectivity: 1.48, milkiness: 0.44, dispersion: 0.314, maxRefraction: 0.054,
  sky: 3.54, sheen: 0.9, silver: 1.53, gold: 0.64, rim: 0.82,
  flowers: 0.27, flowerSize: 1.09, pollen: 0.83, gusts: 0.85,
  wind: 0.45, sway: 0.92, grassHeight: 1.61, grassWidth: 0.86, sunlight: 1.12, haze: 2.76,
  handheld: 0.51, focus: 5.689646, aperture: 1.4, exposure: 0.84,
  bloom: 0.154, bloomThreshold: 0.75, bloomKnee: 0.69, bloomRadius: 1.88, saturation: 1.09, vignette: 0.28, grain: 0.085,
} satisfies Record<string, Uniform>;
export const state = {
  playback: matchMedia("(prefers-reduced-motion: reduce)").matches && !search.has("capture") ? "paused" : "playing",
  view: search.has("clear") ? "clear" : "veil",
  revision: 0,
};
export const still: { render?: () => Promise<Blob> } = {};

export function togglePlayback() {
  state.playback = state.playback === "paused" ? "playing" : "paused";
  state.revision++;
}

export function toggleVeil() {
  state.view = state.view === "veil" ? "clear" : "veil";
  state.revision++;
}

function download(name: string, blob: Blob) {
  const link = document.createElement("a");
  link.download = name;
  link.href = URL.createObjectURL(blob);
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export async function save() {
  if (still.render) download("the-veil-4k.png", await still.render());
}

export function exportConfig() {
  download("the-veil.json", new Blob([JSON.stringify(settings, null, 2)], { type: "application/json" }));
}

window.addEventListener("keydown", (e) => {
  if (e.repeat || e.altKey || e.ctrlKey || e.metaKey || (e.target as Element).matches("input,select,textarea")) return;
  if (e.code === "KeyV") toggleVeil();
  if (e.code === "KeyP") togglePlayback();
  if (e.code === "KeyS") void save();
  if (e.code === "KeyF" && document.fullscreenEnabled) {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen();
  }
});
