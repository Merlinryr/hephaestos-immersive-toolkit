import { track, type Tracked } from "@hephaestos/kit/dom";
import { clamp, damp } from "@hephaestos/kit/input";
import { createPreloader, fetchWithProgress } from "@hephaestos/kit/preload";
import { mount, type StatusDetail } from "@hephaestos/kit/shell";
import { CHAPTERS, colorName, END, forge, START, type Placement } from "./process.ts";
import json from "./scene.json";
import { Forge } from "./scene.ts";
import type { Drive } from "./uniforms.ts";

const $ = <T extends HTMLElement = HTMLElement>(q: string) => document.querySelector<T>(q)!;
const root = document.documentElement;
const stage = $("#stage");
const video = $<HTMLVideoElement>("#fallback");
const [degrees, color] = $("#readout").children;
const still = matchMedia("(prefers-reduced-motion: reduce)");
const page = new AbortController();
const { signal } = page;

const sections = track([...document.querySelectorAll("section")], stage, signal);
const slots = track([...document.querySelectorAll(".slot")], stage, signal);
const pointer = { x: 0, y: 0 };
let picked: number | undefined;
let temper: number | undefined;

addEventListener("pointermove", (e) => {
  pointer.x = (e.clientX / innerWidth) * 2 - 1;
  pointer.y = (e.clientY / innerHeight) * 2 - 1;
}, { signal, passive: true });
$("fieldset").addEventListener("change", (e) => (picked = +(e.target as HTMLInputElement).value), { signal });

const chapter = (list: Tracked[]) => list.reduce((t, { view }) => t + clamp(view.top / view.h, 0, 1), 0);
const target = () => {
  const t = chapter(sections.update());
  return { t, place: slots.update()[Math.min(CHAPTERS - 1, Math.floor(t))].view };
};

const show = (t: number) => {
  const bar = forge(t, temper);
  const text = `${Math.round(bar.celsius).toLocaleString("en")} °C`;
  if (degrees.textContent !== text) degrees.textContent = text;
  const name = colorName(bar);
  if (color.textContent !== name) color.textContent = name;
  const light = bar.night > 0.5 ? "night" : "day";
  if (root.dataset.light !== light) root.dataset.light = light;
  return bar;
};

let now: { t: number; place: Placement } | undefined;
let sway = { x: 0, y: 0 };
const scroll: Drive = (dt, time) => {
  const goal = target();
  const ease = (a: number, b: number, lambda: number) => (still.matches ? b : damp(a, b, lambda, dt));
  now ??= goal;
  const { place: a } = now;
  const { place: b } = goal;
  now = {
    t: ease(now.t, goal.t, 9),
    place: { cx: ease(a.cx, b.cx, 6), cy: ease(a.cy, b.cy, 6), w: ease(a.w, b.w, 6), h: ease(a.h, b.h, 6) },
  };
  // a pick is a temperature to reach, so the film grows or shrinks through every colour between
  if (picked !== undefined && now.t >= 5) temper = ease(temper ?? forge(now.t).celsius, picked, 3);
  const { bend } = show(now.t);
  const motion = still.matches ? 0 : 1;
  sway = { x: ease(sway.x, pointer.x * motion, 4), y: ease(sway.y, pointer.y * motion, 4) };
  return {
    ...now, temper,
    yaw: 0.22 + sway.x * 0.25 + bend * 0.3 * Math.sin(time * 0.45) * motion,
    pitch: 0.28 + sway.y * 0.15,
  };
};

const film: Drive = (_, time) => {
  const k = Math.min(1, time / ((json.settings.loopFrames - 1) / 60));
  return { t: START + (END - START) * k, place: { cx: 0, cy: 0, w: 1.7, h: 1.2 }, yaw: 0.22, pitch: 0.28 };
};

// Tier C: the captured film follows the scroll in place of the scene
const playFilm = () => {
  video.src = "/capture.mp4";
  video.preload = "auto";
  video.load();
  const tick = () => {
    if (signal.aborted) return;
    requestAnimationFrame(tick);
    const { t, place } = target();
    show(t);
    const w = (place.w * innerWidth) / 2 / 0.85;
    const side = t < 3 ? w : Math.min(w, (place.h * innerHeight) / 2 / 0.6);
    video.style.width = `${side}px`;
    video.style.transform = `translate(${((place.cx + 1) * innerWidth - side) / 2}px, ${((1 - place.cy) * innerHeight - side) / 2}px)`;
    const at = clamp((t - START) / (END - START), 0, 1) * (video.duration || 0);
    if (!video.seeking && Math.abs(video.currentTime - at) > 1 / 60) video.currentTime = at;
  };
  tick();
};

const capture = location.search.includes("capture");
if (capture) root.dataset.capture = "";
const drive = capture ? film : scroll;

const preloader = createPreloader();
preloader.onProgress(({ ratio, done }) => {
  if (!done) color.textContent = `Loading ${Math.round(ratio * 100)}%`;
});
const bin = preloader.track("bar", (report) => fetchWithProgress("/bar.bin", report));

let playing = false;
stage.addEventListener("hephaestos:status", (e) => {
  const { status, tier } = (e as CustomEvent<StatusDetail>).detail;
  Object.assign(document.body.dataset, { status, tier });
  if (tier === "C" && !playing) playing = true, playFilm();
});
mount(stage, async (ctx) => Forge.create(ctx, await bin, drive), {
  fallback: "",
  webgl2: async (ctx) => (await import("./webgl2.ts")).forgeGL(ctx, await bin, drive),
  onError: (error) => console.error(error.kind, error.message),
  debug: () => import("@hephaestos/kit/debug"),
});
// the shell ends on pagehide, so a page restored from the back-forward cache needs a new start
addEventListener("pagehide", () => page.abort(), { once: true });
addEventListener("pageshow", (e) => e.persisted && location.reload());
