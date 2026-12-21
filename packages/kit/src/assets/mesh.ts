export type BinMesh = { vertexCount: number; indexCount: number; min: [number, number, number]; max: [number, number, number]; vertexBytes: Uint8Array; indexBytes: Uint8Array };
export type MeshInput = { positions: Float32Array; normals?: Float32Array; uvs?: Float32Array; indices: Uint32Array };

export const BIN_HEADER = 32;
export const BIN_STRIDE = 16;

export const BIN_VERTEX_LAYOUT: GPUVertexBufferLayout = {
  arrayStride: BIN_STRIDE,
  attributes: [
    { shaderLocation: 0, offset: 0, format: "unorm16x4" },
    { shaderLocation: 1, offset: 8, format: "snorm8x4" },
    { shaderLocation: 2, offset: 12, format: "unorm16x2" },
  ],
};

export const unpackBinPosition = /* wgsl */ `
fn unpackBinPosition(p: vec4f, bmin: vec3f, bmax: vec3f) -> vec3f { return mix(bmin, bmax, p.xyz); }`;

export function parseBinMesh(buffer: ArrayBuffer | Uint8Array): BinMesh {
  const u8 = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  if (u8.byteLength < BIN_HEADER) throw new Error(`bin: truncated header (${u8.byteLength} bytes)`);
  const v = new DataView(u8.buffer, u8.byteOffset, BIN_HEADER);
  const vertexCount = v.getUint32(0, true);
  const indexCount = v.getUint32(4, true);
  const f = (o: number) => v.getFloat32(o, true);
  const vEnd = BIN_HEADER + vertexCount * BIN_STRIDE;
  const iEnd = vEnd + indexCount * 4;
  if (u8.byteLength !== iEnd) throw new Error(`bin: expected ${iEnd} bytes, got ${u8.byteLength}`);
  return {
    vertexCount,
    indexCount,
    min: [f(8), f(12), f(16)],
    max: [f(20), f(24), f(28)],
    vertexBytes: u8.subarray(BIN_HEADER, vEnd),
    indexBytes: u8.subarray(vEnd, iEnd),
  };
}

export function uploadBinMesh(device: GPUDevice, buffer: ArrayBuffer | Uint8Array, label = "bin") {
  const mesh = parseBinMesh(buffer);
  const make = (data: Uint8Array, usage: number, tag: string) => {
    const b = device.createBuffer({ label: `${label}.${tag}`, size: Math.max(4, data.byteLength), usage: usage | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(b, 0, data as Uint8Array<ArrayBuffer>);
    return b;
  };
  return {
    ...mesh,
    vertexBuffer: make(mesh.vertexBytes, GPUBufferUsage.VERTEX, "vertices"),
    indexBuffer: make(mesh.indexBytes, GPUBufferUsage.INDEX, "indices"),
  };
}

export function encodeBinMesh({ positions, normals, uvs, indices }: MeshInput): Uint8Array<ArrayBuffer> {
  const n = positions.length / 3;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i++) {
    const c = i % 3;
    min[c] = Math.min(min[c], positions[i]);
    max[c] = Math.max(max[c], positions[i]);
  }
  if (!n) min.fill(0), max.fill(0);
  const out = new Uint8Array(BIN_HEADER + n * BIN_STRIDE + indices.length * 4);
  const v = new DataView(out.buffer);
  v.setUint32(0, n, true);
  v.setUint32(4, indices.length, true);
  for (let c = 0; c < 3; c++) v.setFloat32(8 + c * 4, min[c], true), v.setFloat32(20 + c * 4, max[c], true);
  const unorm = (x: number) => Math.round(Math.min(1, Math.max(0, x)) * 65535);
  for (let i = 0; i < n; i++) {
    const o = BIN_HEADER + i * BIN_STRIDE;
    for (let c = 0; c < 3; c++) {
      const r = max[c] - min[c];
      v.setUint16(o + c * 2, r ? unorm((positions[i * 3 + c] - min[c]) / r) : 0, true);
      v.setInt8(o + 8 + c, normals ? Math.round(Math.min(1, Math.max(-1, normals[i * 3 + c])) * 127) : 0);
    }
    v.setUint16(o + 6, 65535, true);
    // shortcut: UVs clamp to [0, 1]; switch to a scale/offset header field if tiled UVs appear
    if (uvs) v.setUint16(o + 12, unorm(uvs[i * 2]), true), v.setUint16(o + 14, unorm(uvs[i * 2 + 1]), true);
  }
  new Uint32Array(out.buffer, BIN_HEADER + n * BIN_STRIDE, indices.length).set(indices);
  return out;
}
