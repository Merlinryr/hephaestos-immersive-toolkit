// Writes public/logo.svg from the ring geometry. Seen from the front, the twisted bar is 12 leaf-shaped faces.
import { writeFileSync } from "node:fs";
import { HALF, place, twist, VIEW } from "../ring.ts";

const Q = Math.PI / 2, SCALE = 512 / VIEW;
const n = (x) => +x.toFixed(1);
const lerp = (a, b, k) => a + (b - a) * k;
const px = ([x, y]) => [256 + x * SCALE, 256 - y * SCALE];

// ring position where the twist reaches an angle
const when = (angle) => {
  let lo = -0.5, hi = 1.5;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (twist(mid) < angle) lo = mid; else hi = mid;
  }
  return lo;
};

// height on the ring (-1 bottom, 1 top) to colour: ember, then dull red, then steel
const HEAT = [[-1, 255, 148, 44], [-0.35, 250, 112, 22], [0.05, 214, 66, 14], [0.32, 122, 34, 22], [0.55, 84, 78, 84], [0.8, 142, 152, 161], [1, 190, 199, 206]];
const heat = (h) => {
  const i = Math.max(1, HEAT.findIndex(([at]) => h <= at));
  const [a, b] = [HEAT[i - 1], HEAT[i]];
  const k = (h - a[0]) / (b[0] - a[0]);
  return [1, 2, 3].map((c) => lerp(a[c], b[c], k));
};
const hex = (rgb) => "#" + rgb.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("");

// hot metal turns red in shadow, steel only gets darker
const shade = (rgb, light) => rgb.map((v, i) => v * lerp(lerp(0.5, [0.74, 0.4, 0.3][i], Math.max(0, rgb[0] - rgb[2]) / 255), 1.12, light));

const defs = [], faces = [], edges = [];
for (let m = 0; m < 12; m++) {
  const [u0, u1] = [when((m - 1) * Q), when((m + 1) * Q)];
  const tilt = (u) => twist(u) - m * Q;
  const edge = (side) => (u) => px(place(u, HALF * Math.SQRT2 * Math.cos(Q + tilt(u) + (side * Q) / 2), 0));
  const curve = (f, from, to, count = m ? 6 : 14) => {
    const h = (to - from) / count, e = h * 1e-3;
    let d = "";
    for (let i = 0; i < count; i++) {
      const a = from + i * h, b = a + h;
      const [p, pe, q, qe] = [f(a), f(a + e), f(b), f(b - e)];
      const c = (o, t) => [0, 1].map((k) => n(o[k] + ((t[k] - o[k]) * h) / e / 3));
      d += `C${[...c(p, pe), ...c(q, qe), ...q.map(n)].join(" ")}`;
    }
    return d;
  };
  const start = edge(1)(u0).map(n).join(" ");
  faces.push(`<path fill="url(#f${m})" stroke="url(#f${m})" d="M${start}${curve(edge(1), u0, u1)}${curve(edge(-1), u1, u0)}Z"/>`);
  // an edge shows a highlight only where the faces on both sides are visible
  const rise = when((m - 1) * Q + 0.12); // past the flat top, where the twist is constant
  edges.push(`<path stroke="url(#e${m})" d="M${edge(1)(rise).map(n).join(" ")}${curve(edge(1), rise, when(m * Q))}"/>`);

  // the top face is symmetric, so its gradient is vertical; the others run along the face
  const from = m ? u0 : 0;
  const mid = (u) => px(place(u, 0, 0));
  const [a, b] = [mid(from), m ? mid(u1) : [256, mid(u1)[1]]];
  const axis = [b[0] - a[0], b[1] - a[1]];
  const stops = (tint, fade) => Array.from({ length: 7 }, (_, i) => {
    const u = lerp(from, u1, i / 6), p = mid(u), d = tilt(u);
    const at = ((p[0] - a[0]) * axis[0] + (p[1] - a[1]) * axis[1]) / (axis[0] ** 2 + axis[1] ** 2);
    const [ix, iy] = [Math.sin(2 * Math.PI * u), -Math.cos(2 * Math.PI * u)];
    const light = Math.max(0, -Math.sin(d) * (ix * (m ? -0.45 : 0) + iy * 0.6) + Math.cos(d) * 0.66);
    const rgb = heat(Math.cos(2 * Math.PI * u));
    return `<stop offset="${+Math.min(1, Math.max(0, at)).toFixed(3)}" stop-color="${hex(tint(rgb, light))}"${fade ? ` stop-opacity="${+Math.min(1, Math.abs(d) * 1.5).toFixed(2)}"` : ""}/>`;
  }).join("");
  const box = `gradientUnits="userSpaceOnUse" x1="${n(a[0])}" y1="${n(a[1])}" x2="${n(b[0])}" y2="${n(b[1])}"`;
  defs.push(`<linearGradient id="f${m}" ${box}>${stops((c, l) => shade(c, l))}</linearGradient>`);
  defs.push(`<linearGradient id="e${m}" ${box}>${stops((c, l) => c.map((v, i) => lerp(v, [255, 226, 180][i], 0.25 + 0.45 * l)), true)}</linearGradient>`);
}

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-label="Hephaestos">
<defs>${defs.join("\n")}</defs>
<g stroke-width=".8" stroke-linejoin="round">${faces.join("\n")}</g>
<g fill="none" stroke-width="2.4" stroke-linecap="round">${edges.join("\n")}</g>
</svg>
`;
writeFileSync(new URL("../public/logo.svg", import.meta.url), svg);
console.log(`logo.svg ${(svg.length / 1024).toFixed(1)} KB`);
