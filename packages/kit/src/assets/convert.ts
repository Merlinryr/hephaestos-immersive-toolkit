import type { Gltf } from "./gltf.ts";
import { encodeBinMesh } from "./mesh.ts";

export function smoothNormals(positions: Float32Array, indices: Uint32Array) {
  const n = new Float32Array(positions.length);
  for (let t = 0; t + 2 < indices.length; t += 3) {
    const [a, b, c] = [indices[t] * 3, indices[t + 1] * 3, indices[t + 2] * 3];
    const e1 = [0, 1, 2].map((k) => positions[b + k] - positions[a + k]);
    const e2 = [0, 1, 2].map((k) => positions[c + k] - positions[a + k]);
    const f = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    for (const v of [a, b, c]) for (let k = 0; k < 3; k++) n[v + k] += f[k];
  }
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1;
    n[i] /= l, n[i + 1] /= l, n[i + 2] /= l;
  }
  return n;
}

export function gltfToBin(gltf: Gltf, { mesh = 0 }: { mesh?: number | string } = {}) {
  const m = typeof mesh === "number" ? gltf.meshes[mesh] : gltf.meshes.find((x) => x.name === mesh);
  if (!m) throw new Error(`gltf: mesh ${mesh} not found`);
  const vCount = m.primitives.reduce((s, p) => s + p.positions.length / 3, 0);
  const iCount = m.primitives.reduce((s, p) => s + (p.indices?.length ?? p.positions.length / 3), 0);
  const positions = new Float32Array(vCount * 3);
  const normals = new Float32Array(vCount * 3);
  const uvs = new Float32Array(vCount * 2);
  const indices = new Uint32Array(iCount);
  let vo = 0;
  let io = 0;
  for (const p of m.primitives) {
    const n = p.positions.length / 3;
    const idx = p.indices ?? Uint32Array.from({ length: n }, (_, i) => i);
    positions.set(p.positions, vo * 3);
    normals.set(p.normals ?? smoothNormals(p.positions, idx), vo * 3);
    if (p.uvs) uvs.set(p.uvs, vo * 2);
    for (let i = 0; i < idx.length; i++) indices[io + i] = idx[i] + vo;
    vo += n;
    io += idx.length;
  }
  return encodeBinMesh({ positions, normals, uvs, indices });
}
