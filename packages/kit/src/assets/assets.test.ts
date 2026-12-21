import test from "node:test";
import assert from "node:assert/strict";
import { BIN_STRIDE, encodeBinMesh, parseBinMesh } from "./mesh.ts";
import { parseGltf } from "./gltf.ts";
import { gltfToBin } from "./convert.ts";
import { ktx2GpuByteSize, parseKtx2 } from "./ktx2.ts";
import { parseHdr, toHalf } from "./hdr.ts";
import { mipCount } from "./texture.ts";
import { createSectionLoader } from "./section.ts";
import { createPreloader } from "../preload/index.ts";

const half = (h: number) => {
  const e = (h >> 10) & 31;
  const m = h & 1023;
  return (h & 0x8000 ? -1 : 1) * (e ? 2 ** (e - 15) * (1 + m / 1024) : 2 ** -14 * (m / 1024));
};

function glb(json: object, bin: Uint8Array) {
  const j = new TextEncoder().encode(JSON.stringify(json));
  const jl = (j.length + 3) & ~3;
  const bl = (bin.length + 3) & ~3;
  const out = new Uint8Array(12 + 8 + jl + 8 + bl).fill(0x20, 20, 20 + jl);
  const v = new DataView(out.buffer);
  v.setUint32(0, 0x46546c67, true), v.setUint32(4, 2, true), v.setUint32(8, out.length, true);
  v.setUint32(12, jl, true), v.setUint32(16, 0x4e4f534a, true), out.set(j, 20);
  v.setUint32(20 + jl, bl, true), v.setUint32(24 + jl, 0x004e4942, true);
  out.fill(0, 28 + jl), out.set(bin, 28 + jl);
  return out;
}

function quantizedGlb() {
  const pos = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 0.3, 0.7, -2]);
  const nrm = new Int8Array([0, 0, 127, 0, 0, 0, 127, 0, 0, 0, 127, 0, 0, 0, -127, 0]);
  const uv = new Uint16Array([0, 0, 65535, 0, 0, 65535, 32768, 32768]);
  const idx = new Uint16Array([0, 1, 2, 0, 2, 3]);
  const bin = new Uint8Array(48 + 16 + 16 + 12);
  bin.set(new Uint8Array(pos.buffer), 0), bin.set(new Uint8Array(nrm.buffer), 48), bin.set(new Uint8Array(uv.buffer), 64), bin.set(new Uint8Array(idx.buffer), 80);
  const json = {
    asset: { version: "2.0" },
    extensionsUsed: ["KHR_mesh_quantization"],
    buffers: [{ byteLength: bin.length }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: 48 },
      { buffer: 0, byteOffset: 48, byteLength: 16, byteStride: 4 },
      { buffer: 0, byteOffset: 64, byteLength: 16 },
      { buffer: 0, byteOffset: 80, byteLength: 12 },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 4, type: "VEC3" },
      { bufferView: 1, componentType: 5120, normalized: true, count: 4, type: "VEC3" },
      { bufferView: 2, componentType: 5123, normalized: true, count: 4, type: "VEC2" },
      { bufferView: 3, componentType: 5123, count: 6, type: "SCALAR" },
    ],
    meshes: [{ name: "quad", primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, indices: 3 }] }],
    nodes: [
      { name: "root", translation: [1, 2, 3], children: [1] },
      { name: "child", mesh: 0, rotation: [0, Math.SQRT1_2, 0, Math.SQRT1_2], scale: [2, 2, 2] },
      { name: "flat", matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 5, 6, 7, 1] },
    ],
  };
  return { file: glb(json, bin), pos };
}

test("glb: quantized attributes, indices, node TRS by name", async () => {
  const g = await parseGltf(quantizedGlb().file);
  const p = g.meshes[0].primitives[0];
  assert.deepEqual([...p.normals!.slice(9)], [0, 0, -1]);
  assert.ok(Math.abs(p.uvs![6] - 32768 / 65535) < 1e-6);
  assert.deepEqual([...p.indices!], [0, 1, 2, 0, 2, 3]);
  const w = g.nodes.child.worldMatrix;
  // child x axis -> -z * 2, translated by parent
  assert.ok(Math.abs(w[2] + 2) < 1e-6 && Math.abs(w[0]) < 1e-6);
  assert.deepEqual([...w.slice(12)], [1, 2, 3, 1]);
  assert.deepEqual([...g.nodes.flat.worldMatrix.slice(12, 15)], [5, 6, 7]);
});

test("gltf: data URI buffer and unnormalized i16 positions", async () => {
  const raw = new Int16Array([1, -2, 3, 0]);
  const uri = "data:application/octet-stream;base64," + btoa(String.fromCharCode(...new Uint8Array(raw.buffer)));
  const g = await parseGltf(new TextEncoder().encode(JSON.stringify({
    buffers: [{ uri, byteLength: 8 }],
    bufferViews: [{ buffer: 0, byteLength: 8 }],
    accessors: [{ bufferView: 0, componentType: 5122, count: 1, type: "VEC3" }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
  })));
  assert.deepEqual([...g.meshes[0].primitives[0].positions], [1, -2, 3]);
  await assert.rejects(parseGltf({ buffers: [{ uri: "x.bin" }] }), /no buffer loader/);
});

test("gltf: EXT_meshopt_compression dispatches to decoder", async () => {
  const calls: unknown[][] = [];
  const decoder = {
    ready: Promise.resolve(),
    decodeGltfBuffer(target: Uint8Array, count: number, size: number, source: Uint8Array, mode: string, filter?: string) {
      calls.push([count, size, source.length, mode, filter]);
      new Float32Array(target.buffer).set([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    },
  };
  const json = {
    buffers: [{ byteLength: 10 }, { byteLength: 36, extensions: { EXT_meshopt_compression: { fallback: true } } }],
    bufferViews: [{ buffer: 1, byteLength: 36, byteStride: 12, extensions: { EXT_meshopt_compression: { buffer: 0, byteOffset: 2, byteLength: 8, byteStride: 12, count: 3, mode: "ATTRIBUTES", filter: "NONE" } } }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: "VEC3" }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
  };
  const g = await parseGltf(glb(json, new Uint8Array(10)), { meshoptDecoder: decoder });
  assert.deepEqual(calls, [[3, 12, 8, "ATTRIBUTES", "NONE"]]);
  assert.deepEqual([...g.meshes[0].primitives[0].positions], [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  await assert.rejects(parseGltf(glb(json, new Uint8Array(10))), /meshoptDecoder/);
});

test("V1: glTF -> .bin -> GPU unpack matches within quantization error", async () => {
  const { file, pos } = quantizedGlb();
  const mesh = parseBinMesh(gltfToBin(await parseGltf(file), { mesh: "quad" }));
  assert.equal(mesh.vertexCount, 4);
  assert.equal(mesh.indexCount, 6);
  const v = new DataView(mesh.vertexBytes.buffer, mesh.vertexBytes.byteOffset);
  for (let i = 0; i < 4; i++)
    for (let c = 0; c < 3; c++) {
      const q = v.getUint16(i * BIN_STRIDE + c * 2, true) / 65535;
      const gpu = mesh.min[c] + (mesh.max[c] - mesh.min[c]) * q;
      assert.ok(Math.abs(gpu - pos[i * 3 + c]) <= (mesh.max[c] - mesh.min[c]) / 65535 + 1e-6);
    }
  assert.equal(v.getInt8(3 * BIN_STRIDE + 10), -127);
  assert.deepEqual([...new Uint32Array(mesh.indexBytes.slice().buffer)], [0, 1, 2, 0, 2, 3]);
});

test("gltfToBin computes smooth normals when missing", () => {
  const bin = gltfToBin({ meshes: [{ name: "t", primitives: [{ positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]) }] }], nodes: {} });
  const m = parseBinMesh(bin);
  assert.equal(new DataView(m.vertexBytes.buffer, m.vertexBytes.byteOffset).getInt8(10), 127);
  assert.throws(() => gltfToBin({ meshes: [], nodes: {} }, { mesh: "x" }), /not found/);
});

test("parseBinMesh rejects truncated input", () => {
  const bin = encodeBinMesh({ positions: new Float32Array(9), indices: new Uint32Array([0, 1, 2]) });
  assert.throws(() => parseBinMesh(bin.subarray(0, 10)), /truncated/);
  assert.throws(() => parseBinMesh(bin.subarray(0, bin.length - 1)), /expected/);
});

test("V2: 100k-triangle .bin parses in < 20 ms (zero CPU decode)", () => {
  const n = 60000;
  const positions = Float32Array.from({ length: n * 3 }, (_, i) => Math.sin(i));
  const indices = Uint32Array.from({ length: 300000 }, (_, i) => i % n);
  const bin = encodeBinMesh({ positions, indices });
  parseBinMesh(bin);
  const t = performance.now();
  const m = parseBinMesh(bin.buffer);
  const ms = performance.now() - t;
  assert.equal(m.indexCount / 3, 100000);
  assert.ok(ms < 20, `${ms} ms`);
});

function ktx2(vkFormat: number, colorModel: number, w: number, h: number, levels: number[]) {
  const dfd = 80 + levels.length * 24;
  let off = dfd + 48;
  const out = new Uint8Array(off + levels.reduce((a, b) => a + b, 0));
  const v = new DataView(out.buffer);
  out.set([0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a]);
  [vkFormat, 1, w, h, 0, 0, 1, levels.length, 0, dfd, 48].forEach((x, i) => v.setUint32(12 + i * 4, x, true));
  levels.forEach((len, i) => {
    v.setUint32(80 + i * 24, off, true), v.setUint32(88 + i * 24, len, true), v.setUint32(96 + i * 24, len, true);
    out.fill(i + 1, off, off + len);
    off += len;
  });
  out[dfd + 12] = colorModel;
  out[dfd + 14] = 2;
  return out;
}

test("ktx2: header, levels, DFD", () => {
  const k = parseKtx2(ktx2(146, 134, 8, 8, [64, 16, 16]));
  assert.equal(k.mode, "raw");
  assert.equal(k.srgb, true);
  assert.equal(k.levelCount, 3);
  assert.deepEqual([k.width, k.height], [8, 8]);
  assert.deepEqual(k.levels.map((l) => [l.data.length, l.data[0]]), [[64, 1], [16, 2], [16, 3]]);
  assert.equal(parseKtx2(ktx2(0, 163, 4, 4, [8])).mode, "etc1s");
  assert.equal(parseKtx2(ktx2(0, 166, 4, 4, [16])).mode, "uastc");
  assert.throws(() => parseKtx2(new Uint8Array(100)), /identifier/);
  const bad = ktx2(146, 134, 4, 4, [16]);
  new DataView(bad.buffer).setUint32(88, 9999, true);
  assert.throws(() => parseKtx2(bad), /out of range/);
});

test("V3: KTX2 block formats are >= 4x smaller than RGBA8", () => {
  const levels = mipCount(1024, 512);
  const rgba = ktx2GpuByteSize(1024, 512, "rgba8unorm", levels);
  for (const f of ["bc7-rgba-unorm", "astc-4x4-unorm", "etc2-rgba8unorm"] as const) {
    assert.equal(ktx2GpuByteSize(1024, 512, "rgba8unorm", 1) / ktx2GpuByteSize(1024, 512, f, 1), 4, f);
    // mips below 4x4 pad to one block, so the full chain lands just under 4x
    assert.ok(rgba / ktx2GpuByteSize(1024, 512, f, levels) > 3.999, f);
  }
  assert.equal(ktx2GpuByteSize(5, 5, "bc7-rgba-unorm", 1), 4 * 16);
});

test("mipCount", () => {
  assert.equal(mipCount(1, 1), 1);
  assert.equal(mipCount(256, 256), 9);
  assert.equal(mipCount(300, 17), 9);
});

const hdrHeader = (w: number, h: number) => new TextEncoder().encode(`#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${h} +X ${w}\n`);
const cat = (...a: ArrayLike<number>[]) => Uint8Array.from(a.flatMap((x) => [...Array.from(x)]));

test("hdr: uncompressed + old RLE scanlines to float16", () => {
  const f = parseHdr(cat(hdrHeader(3, 1), [128, 64, 0, 129, 1, 1, 1, 2]));
  assert.equal(f.data.length, 12);
  assert.deepEqual([...f.data.slice(0, 4)].map(half), [1, 0.5, 0, 1]);
  assert.deepEqual([...f.data.slice(8)], [...f.data.slice(0, 4)]);
});

test("hdr: new adaptive RLE scanline", () => {
  const w = 8;
  const chan = (v: number) => [128 + w, v];
  const g = [w, 0, 1, 2, 3, 4, 5, 6, 7];
  const f = parseHdr(cat(hdrHeader(w, 1), [2, 2, 0, w], chan(200), g, chan(0), chan(130)));
  for (let x = 0; x < w; x++) {
    assert.ok(Math.abs(half(f.data[x * 4]) - 200 * 2 ** -6) < 0.01);
    assert.equal(half(f.data[x * 4 + 1]), x * 2 ** -6);
    assert.equal(f.data[x * 4 + 3], 0x3c00);
  }
  assert.throws(() => parseHdr(cat(hdrHeader(w, 1), [2, 2, 0, w], chan(1))), /truncated/);
  assert.throws(() => parseHdr(new TextEncoder().encode("P6\n")), /magic/);
});

test("float16: NaN/Inf clamp", () => {
  assert.equal(toHalf(NaN), 0);
  assert.equal(half(toHalf(Infinity)), 65504);
  assert.equal(half(toHalf(-Infinity)), -65504);
  assert.equal(half(toHalf(1e30)), 65504);
  assert.equal(half(toHalf(0.333)), half(toHalf(0.333)));
  assert.ok(Math.abs(half(toHalf(0.333)) - 0.333) < 1e-3);
  assert.equal(half(toHalf(2 ** -20)), 2 ** -20);
  const f = parseHdr(cat(hdrHeader(1, 1), [255, 255, 255, 255]));
  assert.equal(half(f.data[0]), 65504);
});

test("section loader: dedupe, status, preloader progress, unload", async () => {
  const pre = createPreloader();
  const ratios: number[] = [];
  pre.onProgress((p) => ratios.push(p.ratio));
  let calls = 0;
  const disposed: string[] = [];
  let release!: () => void;
  const s = createSectionLoader<string>(pre, {
    hero: {
      load: (report) => (calls++, report(0.5), new Promise((r) => (release = () => r("hero")))),
      dispose: (v) => disposed.push(v),
    },
    bad: { load: () => Promise.reject(new Error("boom")) },
  });
  assert.equal(s.status("hero"), "idle");
  const a = s.load("hero");
  assert.equal(s.load("hero"), a);
  assert.equal(calls, 1);
  assert.equal(s.status("hero"), "loading");
  assert.ok(ratios.includes(0.5));
  release();
  assert.equal(await a, "hero");
  assert.equal(s.status("hero"), "ready");
  assert.equal(pre.progress.ratio, 1);
  s.unload("hero");
  assert.deepEqual(disposed, ["hero"]);
  assert.equal(s.status("hero"), "idle");
  await assert.rejects(s.load("bad"), /boom/);
  assert.equal(s.status("bad"), "error");
  assert.throws(() => s.status("nope"), /unknown/);
  assert.doesNotThrow(() => s.observe({} as Element, "hero")());
});
