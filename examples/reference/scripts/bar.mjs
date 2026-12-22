// Writes public/bar.bin: a square steel bar with rounded edges, along x in [-1, 1].
import { writeFileSync } from "node:fs";
import { encodeBinMesh } from "@hephaestos/kit/assets/mesh";

const LENGTH = 288, CORNER = 4, HALF = 0.058, ROUND = 0.012;
const ring = [];
for (let side = 0; side < 4; side++) {
  for (let i = 0; i <= CORNER; i++) {
    const a = ((side + i / CORNER) * Math.PI) / 2;
    const c = ((side + 0.5) * Math.PI) / 2;
    const center = (HALF - ROUND) * Math.SQRT2;
    ring.push([Math.cos(c) * center + Math.cos(a) * ROUND, Math.sin(c) * center + Math.sin(a) * ROUND, Math.cos(a), Math.sin(a)]);
  }
}
const R = ring.length;
const positions = [], normals = [], uvs = [], indices = [];
for (let i = 0; i <= LENGTH; i++) {
  for (let j = 0; j <= R; j++) {
    const [y, z, ny, nz] = ring[j % R];
    positions.push((i / LENGTH) * 2 - 1, y, z);
    normals.push(0, ny, nz);
    uvs.push(i / LENGTH, j / R);
  }
}
for (let i = 0; i < LENGTH; i++) {
  for (let j = 0; j < R; j++) {
    const a = i * (R + 1) + j, b = a + R + 1;
    indices.push(a, a + 1, b, b, a + 1, b + 1);
  }
}
for (const x of [-1, 1]) {
  const base = positions.length / 3;
  for (const [y, z] of [[0, 0], ...ring]) positions.push(x, y, z), normals.push(x, 0, 0), uvs.push((x + 1) / 2, 0);
  for (let j = 0; j < R; j++) {
    const a = base + 1 + j, b = base + 1 + ((j + 1) % R);
    indices.push(...(x > 0 ? [base, a, b] : [base, b, a]));
  }
}
const bin = encodeBinMesh({ positions: new Float32Array(positions), normals: new Float32Array(normals), uvs: new Float32Array(uvs), indices: new Uint32Array(indices) });
writeFileSync(new URL("../public/bar.bin", import.meta.url), bin);
console.log(`bar.bin ${positions.length / 3} vertices, ${indices.length / 3} triangles, ${(bin.length / 1024).toFixed(0)} KB`);
