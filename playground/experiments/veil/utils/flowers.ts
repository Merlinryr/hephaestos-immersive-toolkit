import { encodeBinMesh, smoothNormals } from "@hephaestos/kit/assets";
import { hexToRgba, seededRandom } from "@hephaestos/kit/utils";

type Point = [number, number, number];
type Species = [name: string, color: string, rays: number, radius: number, width: number, cup: number, heart: number];

const species: Species[] = [
  ["Oxeye daisy", "fff9ec", 19, 0.045, 0.148, -0.07, 2],
  ["Field poppy", "e83119", 5, 0.055, 0.814, 0.54, 3],
  ["Cornflower", "5279fb", 13, 0.034, 0.208, 0.32, 4],
  ["Buttercup", "ffbf15", 5, 0.026, 0.53, 0.51, 2],
  ["Cosmos", "ef7598", 8, 0.053, 0.366, 0.08, 2],
  ["Wood anemone", "f7e6ff", 7, 0.042, 0.403, 0.37, 3],
  ["Chicory", "96bcff", 14, 0.032, 0.175, 0.09, 4],
  ["Coreopsis", "ff9b08", 9, 0.04, 0.34, -0.04, 3],
  ["Fireweed", "da6193", 0, 0.015, 0.42, 0.1, 2],
  ["Meadow sage", "8262e4", 0, 0.014, 0.58, 0.6, 4],
  ["Wild carrot", "fffbe6", 0, 0.048, 0, 0, 0],
  ["Red clover", "cc4a78", 0, 0.023, 0, 0, 0],
  ["Harebell", "929aff", 0, 0.021, 0.5, 0, 0],
];
const palette = ["36502c", "74913d", "f5a20d", "321820", "3e325c", ...species.map((s) => s[1])];
export const pigments = palette.map((color) => "vec3f(" + hexToRgba(color).slice(0, 3).join(",") + ")").join(",");
const tau = 2 * Math.PI;
const spiral = 2.39996323;

export function wildflowers() {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [], seeds: number[] = [];
  const draws: { start: number; count: number; offset: number; instances: number }[] = [];
  const random = seededRandom(8057);
  const scatter = seededRandom(1337);
  const vertex = (x: number, y: number, z: number, pigment: number, value: number) => {
    pos.push(x, y, z);
    uv.push(pigment / 255, value);
  };
  function grid(rows: number, cols: number, plot: (t: number, s: number) => void) {
    for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) {
      const k = pos.length / 3;
      plot(i / rows, j / cols);
      if (i && j) idx.push(k-cols-2, k-1, k, k, k-cols-1, k-cols-2);
    }
  }

  function plant([name,, rays, radius, width, cup, heart]: Species, color: number, far: boolean) {
    function stem(a: Point, b: Point, r: number, segments = 1) {
      grid(segments, 3, (t, s) => vertex(
        a[0] + (b[0]-a[0])*t + r*Math.cos(s*tau), a[1] + (b[1]-a[1])*t,
        a[2] + (b[2]-a[2])*t + r*Math.sin(s*tau), 0, 0.45 + 0.38*t));
    }
    function disk(p: Point, r: number, h: number, pigment: number, sides: number) {
      grid(far ? 1 : 2, sides, (t, s) => {
        const a = t * Math.PI * 0.5;
        vertex(p[0] + r*Math.cos(s*tau)*Math.cos(a), p[1] + h*Math.sin(a), p[2] + r*Math.sin(s*tau)*Math.cos(a), pigment, 0.49 + 0.49*t);
      });
    }
    function ray(p: Point, a: number, len: number, w: number, pitch: number, pigment: number, rows: number) {
      const dx = Math.cos(a), dz = Math.sin(a), twist = random() - 0.5;
      const fold = 0.075 + random() * 0.12;
      grid(rows, rows > 2 ? 4 : Math.min(rows, 2), (t, s) => {
        const v = 2*s - 1;
        const along = (0.078 + 0.92*t) * len * (1 - 0.124*v*v - 0.048*Math.cos(12*s)*t);
        const profile = pigment === 1 ? 0.01 + Math.sin(t*Math.PI) : 0.045 + 0.98*Math.sin(2.42*t);
        const across = len * w * v * profile;
        const lift = len * t * (pitch * t + fold * v*v + twist * v * 0.36 + 0.048 * Math.sin(s * 15 + a));
        const value = (0.22 + 0.76*t - 0.1*v*v) * (0.86 + 0.14*Math.sin(a*4.6));
        vertex(p[0] + dx*along - dz*across, p[1] + lift, p[2] + dz*along + dx*across, pigment, value);
      });
    }
    const head: Point = [0, 0.72, 0];
    const spike = name === "Fireweed" || name === "Meadow sage";
    stem([0, 0, 0], head, far ? 0.0036 : 0.0026, far ? 6 : 14);
    if (!far) for (let i = 0; i < 6; i++) {
      ray([0, 0.18 + i*0.078, 0], i*spiral, 0.164-i*0.017, 0.15, 0.3 - random()*0.72, 1, 3);
    }
    if (rays) {
      for (let i = 0; i < rays; i++) {
        const a = tau * (i + 0.16 * random()) / rays;
        ray(head, a, radius * (0.89 + 0.19*random()), width, cup + 0.36 * (random()-0.5), color, far ? 2 : rays > 9 ? 4 : 6);
      }
      disk(head, radius*0.245, radius*0.16, heart, far ? 6 : 13);
      if (far) return;
      for (let i = 0; i < 20; i++) {
        const a = i * spiral, d = radius * 0.236 * Math.sqrt((i + 1) / 20);
        const center: Point = [d*Math.cos(a), head[1] + 0.16*radius - d*0.25, d*Math.sin(a)];
        disk(center, radius * 0.049, radius * 0.081, i % 4 === 1 ? 2 : heart, 3);
      }
    } else if (spike) {
      stem([0, 0.61, 0], [0, 0.91, 0], 0.0016, far ? 3 : 6);
      const count = far ? 19 : 37;
      for (let i = 0; i < count; i++) {
        const a = i*spiral, t = i/count, d = radius * (1.44 - t) * (0.79 + 0.36*random());
        const p: Point = [d*Math.cos(a), 0.65 + t*0.26, d*Math.sin(a)];
        disk(p, d * (far ? 1.1 : 0.68), d, color, far ? 4 : 5);
        for (let j = -1; j <= 1; j++) ray(p, a + 0.91*j, d, width, cup + 0.37*j, color, far ? 1 : 2);
      }
    } else if (name === "Wild carrot") {
      const count = far ? 10 : 19;
      for (let i = 0; i < count; i++) {
        const d = radius * Math.sqrt(i/(count-1));
        const p: Point = [Math.cos(i * spiral)*d, 0.766 - d*0.3, Math.sin(i * spiral)*d];
        stem(head, p, 0.0007);
        if (far) disk(p, 0.018, 0.014, color, 5);
        else for (let j = 0; j < 5; j++) {
          disk([p[0] + Math.cos(j*spiral)*0.008, p[1]+random()*0.005, p[2]+Math.sin(j*spiral)*0.008], 0.006, 0.005, color, 4);
        }
      }
    } else if (name === "Red clover") {
      disk(head, radius, radius * 1.36, color, 10);
      const count = far ? 10 : 47;
      for (let i = 0; i < count; i++) {
        const a = i * spiral, t = i / count, r = radius * Math.sqrt(1-t*t);
        ray([r*Math.cos(a), head[1] + t*radius*1.3, r*Math.sin(a)], a, radius*0.45, 0.37, 1.1 + t, color, far ? 1 : 2);
      }
    } else {
      for (let i = 0; i < 4; i++) {
        const a = i * spiral, x = 0.035*Math.cos(a), z = 0.035*Math.sin(a), y = 0.72-i*0.043;
        stem([0, y-0.032, 0], [x, y, z], 0.0011);
        grid(far ? 2 : 5, far ? 6 : 20, (t, s) => {
          const r = radius * (0.19 + t*t + 0.17*Math.sin(5.1*t));
          vertex(x + r*Math.cos(tau*s), y - radius*t*(1.93+0.38*t*Math.cos(tau*5*s)), z + r*Math.sin(tau*s), color, 0.21+0.78*t);
        });
      }
    }
  }

  for (const far of [false, true]) for (const [id, spec] of species.entries()) {
    const start = idx.length, offset = seeds.length / 4;
    plant(spec, id + 5, far);
    const patches = far ? 19 : 4;
    for (let j = 0; j < patches; j++) {
      const centerZ = far ? 10.1 + scatter() * 32 : 3.2 + scatter()*6.7;
      const centerX = (scatter() - 0.5) * centerZ * (far ? 1.31 : 1.08);
      const group = 2 + Math.floor(scatter() * (far ? 13 : 6));
      for (let k = 0; k < group; k++) {
        const a = scatter()*tau, d = scatter() * (far ? 1.63 : 0.62);
        const x = centerX + d*Math.cos(a), z = centerZ + d*Math.sin(a);
        seeds.push(x, z, 0.74 + 0.54*scatter(), scatter() + (spec[2] ? 0 : 1));
      }
    }
    draws.push({ start, count: idx.length - start, offset, instances: seeds.length/4 - offset });
  }
  const positions = new Float32Array(pos), indices = new Uint32Array(idx);
  const mesh = encodeBinMesh({ positions, uvs: new Float32Array(uv), indices, normals: smoothNormals(positions, indices) });
  return { mesh, draws, seeds: new Float32Array(seeds) };
}
