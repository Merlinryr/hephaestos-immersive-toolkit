export type MeshoptDecoder = {
  ready?: Promise<void>;
  decodeGltfBuffer(target: Uint8Array, count: number, size: number, source: Uint8Array, mode: string, filter?: string): void;
};
export type GltfOptions = { buffer?: (uri: string) => Promise<Uint8Array>; meshoptDecoder?: MeshoptDecoder };
export type GltfPrimitive = { positions: Float32Array; normals?: Float32Array; uvs?: Float32Array; indices?: Uint32Array };
export type GltfMesh = { name: string; primitives: GltfPrimitive[] };
export type GltfNode = {
  name: string;
  mesh?: number;
  translation: number[];
  rotation: number[];
  scale: number[];
  matrix: Float32Array;
  worldMatrix: Float32Array;
};
export type Gltf = { meshes: GltfMesh[]; nodes: Record<string, GltfNode> };

type Json = Record<string, any>;

const GLB_MAGIC = 0x46546c67;
const COMPONENTS: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const READ: Record<number, [number, (v: DataView, o: number) => number, number]> = {
  5120: [1, (v, o) => v.getInt8(o), 127],
  5121: [1, (v, o) => v.getUint8(o), 255],
  5122: [2, (v, o) => v.getInt16(o, true), 32767],
  5123: [2, (v, o) => v.getUint16(o, true), 65535],
  5125: [4, (v, o) => v.getUint32(o, true), 4294967295],
  5126: [4, (v, o) => v.getFloat32(o, true), 1],
};

const dataUri = (uri: string) => Uint8Array.from(atob(uri.slice(uri.indexOf(",") + 1)), (c) => c.charCodeAt(0));

function splitGlb(u8: Uint8Array): [Json, Uint8Array | undefined] {
  const v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (v.getUint32(8, true) > u8.byteLength) throw new Error("glb: truncated");
  let json: Json | undefined;
  let bin: Uint8Array | undefined;
  for (let o = 12; o + 8 <= u8.byteLength; ) {
    const len = v.getUint32(o, true);
    const type = v.getUint32(o + 4, true);
    const chunk = u8.subarray(o + 8, o + 8 + len);
    if (type === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(chunk));
    else if (type === 0x004e4942) bin = chunk;
    o += 8 + len;
  }
  if (!json) throw new Error("glb: missing JSON chunk");
  return [json, bin];
}

export async function parseGltf(data: ArrayBuffer | Uint8Array | Json, opts: GltfOptions = {}): Promise<Gltf> {
  let json: Json;
  let bin: Uint8Array | undefined;
  if (data instanceof ArrayBuffer || data instanceof Uint8Array) {
    const u8 = data instanceof Uint8Array ? data : new Uint8Array(data);
    const glb = u8.byteLength >= 12 && new DataView(u8.buffer, u8.byteOffset).getUint32(0, true) === GLB_MAGIC;
    [json, bin] = glb ? splitGlb(u8) : [JSON.parse(new TextDecoder().decode(u8)), undefined];
  } else json = data;

  const buffers = await Promise.all(
    (json.buffers ?? []).map((b: Json) => {
      if (b.uri === undefined) return bin ?? new Uint8Array(b.byteLength ?? 0);
      if (b.uri.startsWith("data:")) return dataUri(b.uri);
      if (!opts.buffer) throw new Error(`gltf: no buffer loader for ${b.uri}`);
      return opts.buffer(b.uri);
    }),
  );

  const views: Uint8Array[] = [];
  for (const bv of json.bufferViews ?? []) {
    const mo = bv.extensions?.EXT_meshopt_compression;
    if (mo) {
      const dec = opts.meshoptDecoder;
      if (!dec) throw new Error("gltf: EXT_meshopt_compression needs a meshoptDecoder");
      await dec.ready;
      const target = new Uint8Array(mo.count * mo.byteStride);
      const src = buffers[mo.buffer].subarray(mo.byteOffset ?? 0, (mo.byteOffset ?? 0) + mo.byteLength);
      dec.decodeGltfBuffer(target, mo.count, mo.byteStride, src, mo.mode, mo.filter);
      views.push(target);
    } else views.push(buffers[bv.buffer].subarray(bv.byteOffset ?? 0, (bv.byteOffset ?? 0) + bv.byteLength));
  }

  const accessor = (i: number, Out: Float32ArrayConstructor | Uint32ArrayConstructor) => {
    const a = json.accessors[i];
    const comps = COMPONENTS[a.type];
    const out = new Out(a.count * comps);
    // shortcut: sparse accessors and bufferView-less accessors read as zeros; add if an asset needs them
    if (a.bufferView === undefined) return out;
    const [size, read, max] = READ[a.componentType];
    const view = views[a.bufferView];
    const stride = json.bufferViews[a.bufferView].byteStride ?? json.bufferViews[a.bufferView].extensions?.EXT_meshopt_compression?.byteStride ?? size * comps;
    const dv = new DataView(view.buffer, view.byteOffset + (a.byteOffset ?? 0));
    const norm = a.normalized && a.componentType !== 5126;
    for (let e = 0; e < a.count; e++)
      for (let c = 0; c < comps; c++) {
        const x = read(dv, e * stride + c * size);
        out[e * comps + c] = norm ? Math.max(x / max, -1) : x;
      }
    return out;
  };

  const meshes: GltfMesh[] = (json.meshes ?? []).map((m: Json, i: number) => ({
    name: m.name ?? `mesh${i}`,
    primitives: m.primitives.map((p: Json) => ({
      positions: accessor(p.attributes.POSITION, Float32Array),
      normals: p.attributes.NORMAL === undefined ? undefined : accessor(p.attributes.NORMAL, Float32Array),
      uvs: p.attributes.TEXCOORD_0 === undefined ? undefined : accessor(p.attributes.TEXCOORD_0, Float32Array),
      indices: p.indices === undefined ? undefined : accessor(p.indices, Uint32Array),
    })),
  }));

  const list: GltfNode[] = (json.nodes ?? []).map((n: Json, i: number) => {
    const translation = n.translation ?? [0, 0, 0];
    const rotation = n.rotation ?? [0, 0, 0, 1];
    const scale = n.scale ?? [1, 1, 1];
    const matrix = new Float32Array(n.matrix ?? compose(translation, rotation, scale));
    return { name: n.name ?? `node${i}`, mesh: n.mesh, translation, rotation, scale, matrix, worldMatrix: matrix.slice() };
  });
  const visit = (i: number, parent?: Float32Array) => {
    if (parent) list[i].worldMatrix = multiply(parent, list[i].matrix);
    for (const c of json.nodes[i].children ?? []) visit(c, list[i].worldMatrix);
  };
  const children = new Set((json.nodes ?? []).flatMap((n: Json) => n.children ?? []));
  list.forEach((_, i) => children.has(i) || visit(i));
  return { meshes, nodes: Object.fromEntries(list.map((n) => [n.name, n])) };
}

export async function loadGltf(url: string, opts: GltfOptions = {}) {
  const get = async (u: string) => {
    const res = await fetch(u);
    if (!res.ok) throw new Error(`${res.status} ${u}`);
    return new Uint8Array(await res.arrayBuffer());
  };
  const base = new URL(url, globalThis.location?.href);
  return parseGltf(await get(base.href), { buffer: (uri) => get(new URL(uri, base).href), ...opts });
}

export function compose([x, y, z]: number[], [qx, qy, qz, qw]: number[], [sx, sy, sz]: number[]) {
  const [xx, yy, zz, xy, xz, yz, wx, wy, wz] = [qx * qx, qy * qy, qz * qz, qx * qy, qx * qz, qy * qz, qw * qx, qw * qy, qw * qz];
  return [
    (1 - 2 * (yy + zz)) * sx, 2 * (xy + wz) * sx, 2 * (xz - wy) * sx, 0,
    2 * (xy - wz) * sy, (1 - 2 * (xx + zz)) * sy, 2 * (yz + wx) * sy, 0,
    2 * (xz + wy) * sz, 2 * (yz - wx) * sz, (1 - 2 * (xx + yy)) * sz, 0,
    x, y, z, 1,
  ];
}

export function multiply(a: ArrayLike<number>, b: ArrayLike<number>) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}
