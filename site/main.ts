import { track } from "hephaestos-core/dom";
import { damp } from "hephaestos-core/input";
import { mount, type StatusDetail } from "hephaestos-core/shell";
import { Ring, type Drive } from "./scene.ts";

const $ = <T extends HTMLElement = HTMLElement>(q: string) => document.querySelector<T>(q)!;
const stage = $("#stage");
const quench = $("#quench");
const copy = $("#copy");
const still = matchMedia("(prefers-reduced-motion: reduce)");
const page = new AbortController();

// height of the quench front on the ring, and the action that comes next
const STATES = {
  forged: { front: 0.12, next: "cold", action: "Quench it" },
  cold: { front: -0.75, next: "forged", action: "Heat it" },
} as const;
let state: keyof typeof STATES = "forged";
const toggle = () => {
  state = STATES[state].next;
  quench.textContent = STATES[state].action;
};
quench.addEventListener("click", toggle);
$("#slot").addEventListener("click", toggle);

const pointer = { x: 0, y: 0 };
addEventListener("pointermove", (e) => {
  pointer.x = (e.clientX / innerWidth) * 2 - 1;
  pointer.y = (e.clientY / innerHeight) * 2 - 1;
}, { passive: true });

copy.addEventListener("click", async () => {
  const done = await navigator.clipboard.writeText($("#commands").textContent!).then(() => "Copied", () => "Copy failed");
  copy.textContent = done;
  setTimeout(() => (copy.textContent = "Copy"), 1600);
});

const slot = track([$("#slot")], stage, page.signal);
let yaw = 0, pitch = 0;
let front: number = STATES.forged.front;
const drive: Drive = (dt, time) => {
  const ease = (a: number, b: number, lambda: number) => (still.matches ? b : damp(a, b, lambda, dt));
  const motion = still.matches ? 0 : 1;
  yaw = ease(yaw, (pointer.x * 0.45 + Math.sin(time * 0.45) * 0.12) * motion, 4);
  pitch = ease(pitch, (pointer.y * 0.35 + 0.1) * motion, 4);
  front = ease(front, STATES[state].front, 1.6);
  return { place: slot.update()[0].view, yaw, pitch, front, embers: motion * Math.max(0, (front + 0.4) / 0.52) };
};

stage.addEventListener("hephaestos:status", (e) => {
  const { status, tier } = (e as CustomEvent<StatusDetail>).detail;
  Object.assign(document.body.dataset, { status, tier });
});
mount(stage, (ctx) => Ring.create(ctx, drive), {
  fallback: "", // the page shows logo.svg
  onError: (error) => console.error(error.kind, error.message),
  debug: () => import("hephaestos-core/debug"),
});
// the shell ends on pagehide, so a page restored from the back-forward cache needs a new start
addEventListener("pagehide", () => page.abort(), { once: true });
addEventListener("pageshow", (e) => e.persisted && location.reload());
