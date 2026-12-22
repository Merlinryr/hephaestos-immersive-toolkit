// The logo: a square bar, flat at the top, twisted three turns and closed into a ring.
// One source for the WebGPU mesh and for public/logo.svg.
import type { MeshInput } from "hephaestos-core/assets/mesh";

export const HALF = 0.058;
export const VIEW = 0.86; // side of the square that frames the ring
export const TURN = 6 * Math.PI;
const FLAT = 0.1, ROUND = 0.012, LENGTH = 384, CORNER = 4;

const local = (u: number) => Math.min(1, Math.max(0, (u - Math.floor(u) - FLAT) / (1 - 2 * FLAT)));

// u goes one time around the ring from the top
export const twist = (u: number) => {
  const k = local(u);
  return TURN * (Math.floor(u) + k * k * (3 - 2 * k));
};

// a is the offset to the ring centre, b the offset to the viewer
export const place = (u: number, a: number, b: number): [number, number, number] => {
  const th = 2 * Math.PI * u;
  const r = 1 / Math.PI - a;
  return [-Math.sin(th) * r, Math.cos(th) * r, b];
};

export function ringMesh(): MeshInput {
  const profile: number[][] = [];
  for (let side = 0; side < 4; side++) {
    for (let i = 0; i <= CORNER; i++) {
      const n = ((side + i / CORNER) * Math.PI) / 2;
      const c = ((side + 0.5) * Math.PI) / 2;
      const d = (HALF - ROUND) * Math.SQRT2;
      profile.push([Math.cos(c) * d + Math.cos(n) * ROUND, Math.sin(c) * d + Math.sin(n) * ROUND, Math.cos(n), Math.sin(n)]);
    }
  }
  const R = profile.length;
  const positions: number[] = [], normals: number[] = [], indices: number[] = [];
  for (let i = 0; i < LENGTH; i++) {
    const u = i / LENGTH;
    const k = local(u);
    const rate = (TURN * 6 * k * (1 - k)) / (1 - 2 * FLAT) / 2; // per unit of bar length, which is 2
    const c = Math.cos(twist(u)), s = Math.sin(twist(u));
    const tx = -Math.cos(2 * Math.PI * u), ty = -Math.sin(2 * Math.PI * u);
    for (const [y, z, ny, nz] of profile) {
      const a = c * y - s * z, b = s * y + c * z;
      const na = c * ny - s * nz, nb = s * ny + c * nz;
      const nt = (-rate * (a * nb - b * na)) / (1 - Math.PI * a);
      const l = Math.hypot(nt, 1);
      positions.push(...place(u, a, b));
      // inward is (sin, -cos) of the ring angle
      normals.push((tx * nt - ty * na) / l, (ty * nt + tx * na) / l, nb / l);
    }
    for (let j = 0; j < R; j++) {
      const at = (di: number, dj: number) => ((i + di) % LENGTH) * R + ((j + dj) % R);
      indices.push(at(0, 0), at(0, 1), at(1, 0), at(1, 0), at(0, 1), at(1, 1));
    }
  }
  return { positions: new Float32Array(positions), normals: new Float32Array(normals), indices: new Uint32Array(indices) };
}
