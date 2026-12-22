import { clamp, damp, pointer } from "@hephaestos/kit/input";
import { presence, socket, watchdog } from "@hephaestos/kit/installation";
import { fetchWithProgress } from "@hephaestos/kit/preload";
import { mount } from "@hephaestos/kit/shell";
import { colorName, END, forge, START } from "./process.ts";
import { Forge } from "./scene.ts";
import type { Drive } from "./uniforms.ts";

// Set once per venue: ?size=3840x2160 &idle=60 (seconds) &ws=ws://localhost:8080
const query = new URLSearchParams(location.search);
const [width, height] = (query.get("size") ?? "1920x1080").split("x").map(Number);
const idle = Number(query.get("idle") ?? 60) * 1000;
const url = query.get("ws");
const LOOP = 48; // seconds for one attract pass, there and back

const root = document.documentElement;
const stage = document.getElementById("stage")!;
const [degrees, color] = document.getElementById("label")!.children;
const page = new AbortController();
const { signal } = page;
if (query.has("capture")) root.dataset.capture = "";

const visitor = pointer(stage, signal);
const people = presence(signal, { after: idle, onChange: (state) => (root.dataset.presence = state) });
root.dataset.presence = people.state;
if (url) {
  socket(url, (data) => {
    const { x, y } = (data ?? {}) as { x?: unknown; y?: unknown };
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    visitor.x = clamp(x as number, -1, 1);
    visitor.y = clamp(y as number, -1, 1);
    people.wake();
  }, signal);
}

let t = START;
let phase = 0;
let yaw = 0;
let pitch = 0;
const drive: Drive = (dt) => {
  const attract = people.state === "attract";
  // continue the loop from where the visitor left the steel
  if (attract) phase = (phase + dt / LOOP) % 1;
  else phase = (t - START) / (END - START) / 2;
  const k = attract ? 1 - Math.abs(phase * 2 - 1) : (visitor.x + 1) / 2;
  t = damp(t, START + (END - START) * k, 2.5, dt);
  yaw = damp(yaw, attract ? 0.4 * Math.sin(phase * Math.PI * 8) : visitor.x * 0.35, 3, dt);
  pitch = damp(pitch, attract ? 0.28 : 0.28 + visitor.y * 0.3, 3, dt);
  const bar = forge(t);
  degrees.textContent = `${Math.round(bar.celsius).toLocaleString("en")} °C`;
  color.textContent = colorName(bar);
  root.dataset.light = bar.night > 0.5 ? "night" : "day";
  return { t, place: { cx: 0, cy: 0.06, w: 1.5, h: 1.25 }, yaw, pitch };
};

const bin = fetchWithProgress("/bar.bin", () => {});
const handle = mount(stage, async (ctx) => Forge.create(ctx, await bin, drive), {
  size: [width, height],
  adaptive: false,
  maxRetries: Infinity,
  fallback: "",
  onError: (error) => console.error(error.kind, error.message),
  debug: () => import("@hephaestos/kit/debug"),
});
watchdog(handle, signal);
addEventListener("contextmenu", (e) => e.preventDefault(), { signal });
Object.assign(globalThis, { installation: handle });
