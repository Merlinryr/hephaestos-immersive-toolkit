import { seededRandom } from "hephaestos-core/utils";

type Point = [number, number, number];
type Knot = [number, number, number, number];

const add = (a: Point, b: Point, k = 1): Point => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
const delta = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Point, b: Point): Point => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (p: Point): Point => {
  const d = Math.hypot(...p) || 1;
  return [p[0] / d, p[1] / d, p[2] / d];
};

export function growOak(seed = 317) {
  const random = seededRandom(seed);
  const scatter = (): Point => [random() * 2 - 1, random() * 2 - 1, random() * 2 - 1];
  const vertices: number[] = [], indices: number[] = [], clusters: number[] = [];
  const vertex = (p: Point, n: Point, u: number, v: number) => vertices.push(...p, ...n, u, v);

  function limb(path: Point[], radii: number[], sides: number) {
    let side: Point = [0, 0, 1], along = 0;
    const phase = random() * 6.28;
    const span = sides > 24 ? 7 : sides === 24 ? 2 : 1;
    for (let i = 0; i < path.length; i++) {
      const p = path[i], prev = path[Math.max(0, i - 1)], r = radii[i];
      const tangent = unit(delta(path[Math.min(path.length - 1, i + span)], path[Math.max(0, i - span)]));
      const up = unit(cross(tangent, side));
      side = cross(up, tangent);
      along += Math.hypot(...delta(p, prev));
      for (let j = 0; j <= sides; j++) {
        const a = j / sides * Math.PI * 2;
        const n = add(add([0, 0, 0], side, Math.cos(a)), up, Math.sin(a));
        const t = a + phase + along * 0.39;
        const flutes = 1 + 0.086 * Math.sin(t * 5) + 0.053 * Math.cos(t * 11 + along) + 0.033 * Math.sin(t * 17 - 2*along);
        const twist = 0.35 * Math.cos(t * 5) - 0.38 * Math.sin(t * 11 + along) + 0.28 * Math.cos(t * 17 - 2*along);
        const normal = add(n, cross(tangent, n), -twist);
        const k = vertices.length / 8;
        vertex(add(p, n, r * flutes), normal, (a + phase) * Math.max(0.06, radii[0]), along);
        if (i && j) indices.push(k - sides - 2, k - 1, k, k, k - sides - 1, k - sides - 2);
      }
    }
  }

  function grow(start: Point, dir: Point, length: number, radius: number, depth: number, life: number) {
    const points = [start], radii = [radius];
    const count = depth > 1 ? 7 : 4;
    let p = start;
    for (let i = 1; i <= count; i++) {
      dir = unit(add(add(dir, scatter(), 0.54), [0.063, 0.084, 0]));
      p = add(p, dir, length / count);
      points.push(p);
      radii.push(radius * (1 - (depth ? 0.61 : 0.86) * i / count) + 0.0017);
      if (depth && (i === 3 || i === count || (i === 5 && random() < 0.85))) {
        const side = i === count ? dir : unit(add(dir, unit(cross(dir, scatter())), 1.65));
        grow(p, side, length * (0.51 + 0.28 * random()), radius * (i === 3 ? 0.51 : 0.43), depth - 1, life);
      }
      if (depth <= 1 && i > 1 && random() < life && p[1] > 3.2) clusters.push(...p, ...dir, 0.16 + random() * 0.29, -1 - random());
    }
    limb(points, radii, depth > 1 ? 7 : 3);
  }

  function bough(life: number, ...knots: Knot[]) {
    let path: Point[] = knots.map(([x, y, z]) => [x, y, z]);
    let radii = knots.map((k) => k[3]);
    const root = path[0][1] < 0.5 && path.at(-1)![1] < 1;
    const trunk = radii[0] > 0.9;
    if (!root && !trunk) {
      for (let i = 2; i < path.length; i++) {
        const dir = unit(delta(path[i], path[i - 1]));
        const terminal = i === path.length - 1;
        const side = terminal ? dir : unit(add(add(dir, scatter(), 1.6), [0, 0.47, 0]));
        const size = terminal ? 1.24 : 1.45;
        grow(path[i], side, size * (0.66 + random() * 0.68), Math.min(0.105, radii[i] * 0.8), 3, life);
      }
    }
    for (let j = 0; j < (trunk ? 4 : 3); j++) {
      const points: Point[] = [], widths: number[] = [];
      for (let i = 1; i < path.length; i++) {
        const a = path[i - 1], d = delta(path[i], a);
        points.push(a, add(add(a, d, 0.5), scatter(), Math.hypot(...d) * (trunk ? 0.063 : 0.124)));
        widths.push(radii[i - 1], (radii[i] + radii[i - 1]) * (0.46 + random() * 0.08));
      }
      path = [...points, path.at(-1)!];
      radii = [...widths, radii.at(-1)!];
    }
    for (let k = 0; k < (trunk ? 8 : 2); k++) {
      for (let i = 1; i < path.length - 1; i++) {
        const m = add(path[i - 1], path[i + 1]);
        path[i] = add(add([0, 0, 0], path[i], 0.6), m, 0.2);
        radii[i] = radii[i] * 0.6 + (radii[i-1] + radii[i+1]) * 0.2;
      }
    }
    limb(path, radii, trunk ? 96 : 24);
  }

  bough(0, [0,-0.52,0,1.08], [-0.12,0.44,0,0.85], [0.15,1.32,0.14,0.67],
    [0.02,1.95,0.17,0.69], [-0.75,2.77,0.02,0.6], [-0.78,3.54,0,0.57], [-0.35,4.32,0.23,0.39], [-0.38,4.9,0.28,0.29]);
  for (let i = 0; i < 10; i++) {
    const a = 0.63 * i, x = Math.cos(a), z = Math.sin(a);
    bough(0, [0,0.38,0,0.48], [x*0.52,0.42,z*0.52,0.36], [x,0.13,z,0.24], [x*1.93,-0.07,z*1.93,0.084]);
  }
  bough(0.52, [-0.52,3.35,0,0.49], [-1.6,3.75,0.02,0.34], [-2.26,4.37,0,0.27],
    [-3.34,4.3,-0.36,0.19], [-4.18,4.7,-0.36,0.145], [-5.16,4.32,0,0.094], [-5.88,4.55,0.09,0.046]);
  bough(0.32, [-0.74,3.63,0,0.34], [-1.08,4.52,-0.24,0.27], [-1.9,5.19,-0.34,0.22],
    [-1.93,6.17,-0.53,0.155], [-2.82,6.86,-0.47,0.106], [-3.2,7.53,0,0.058]);
  bough(0.04, [-2.23,4.33,0,0.19], [-2.84,5.3,0.53,0.152], [-3.72,5.46,0.8,0.097],
    [-4.35,6.46,0.76,0.06], [-4.3,7.01,0.37,0.026]);
  bough(0.04, [-0.35,4.24,0.21,0.34], [-0.5,5.3,0.23,0.27], [-0.24,6.23,0.15,0.2],
    [-0.85,7.18,-0.1,0.11], [-0.53,7.91,-0.34,0.076], [-0.93,8.52,-0.29,0.04]);
  bough(0.6, [-0.26,4.44,0.2,0.27], [0.65,5.29,0,0.23], [0.8,6.14,0.12,0.195],
    [1.73,6.97,0.05,0.12], [2.78,7.14,-0.13,0.077], [3.3,7.62,0.23,0.039]);
  bough(0.64, [-0.55,3.6,0.03,0.43], [0.24,4.22,-0.31,0.35], [1.2,4.13,-0.52,0.29],
    [2.1,4.44,-0.59,0.245], [2.76,5.3,-0.3,0.2], [3.49,5.45,-0.29,0.11], [4.1,6.17,-0.05,0.061]);
  bough(0.48, [2.08,4.46,-0.59,0.2], [3.02,4.32,-1,0.164], [4.12,4.63,-0.88,0.13],
    [4.68,4.43,-0.79,0.091], [5.38,4.95,-0.64,0.076], [6.45,5.18,-0.9,0.049]);
  bough(0.05, [-0.53,2.88,0.06,0.34], [0.21,3.05,0.6,0.28], [0.97,3.67,1.2,0.18],
    [2.05,3.48,1.66,0.147], [2.87,3.6,1.9,0.081], [3.88,2.98,2.12,0.028]);
  bough(0.38, [-0.33,4.5,0.17,0.26], [-0.75,5.45,1.2,0.21], [-0.31,5.89,2,0.15],
    [-0.73,6.75,2.54,0.08], [-1.24,7.02,2.87,0.05]);
  bough(0.15, [-0.6,3.74,0,0.31], [-0.15,4.4,-1.2,0.19], [-0.42,5.14,-1.9,0.144],
    [-0.23,5.63,-2.61,0.09], [-0.93,5.84,-3.15,0.064]);
  bough(0.21, [-3.34,4.3,-0.36,0.17], [-3.79,4.12,-1.19,0.138], [-4.33,3.54,-1.41,0.088],
    [-5.03,3.45,-1.58,0.062], [-5.52,3.19,-1.74,0.036]);
  bough(0.74, [-1.9,5.19,-0.34,0.21], [-1.27,5.72,0.6,0.16], [-1.29,6.52,0.99,0.122],
    [-1.86,7.27,0.93,0.08], [-1.87,7.98,0.83,0.036]);
  bough(0.36, [1.73,6.97,0.05,0.13], [1.53,7.58,-0.18,0.089], [1.94,8.15,-0.32,0.062],
    [1.85,8.74,-0.58,0.041]);
  bough(0.12, [3.02,4.32,-1,0.14], [3.54,3.91,-0.76,0.09], [4.25,3.57,-1.3,0.071],
    [5.14,3.78,-1.61,0.049], [5.65,3.51,-1.52,0.03]);
  return { vertices: new Float32Array(vertices), indices: new Uint32Array(indices), clusters: new Float32Array(clusters) };
}
