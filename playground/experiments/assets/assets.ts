import { mount } from "@hephaestos/kit/shell";
import { createPreloader } from "@hephaestos/kit/preload";
import { fullscreenVS, fullscreenPass, bindGroup } from "@hephaestos/kit/utils";
import {
  BIN_VERTEX_LAYOUT,
  createSectionLoader,
  encodeBinMesh,
  gltfToBin,
  ktx2GpuByteSize,
  loadKtx2Texture,
  loadTextureArray,
  parseGltf,
  pickCompressedFormat,
  unpackBinPosition,
  uploadBinMesh,
  uploadHdrTexture,
} from "@hephaestos/kit/assets";

const errors: string[] = [];
const app = document.getElementById("app")!;

const buildGlb = (positions: Float32Array, indices: Uint32Array) => {
  const posB = new Uint8Array(positions.buffer, positions.byteOffset, positions.byteLength);
  const idxB = new Uint8Array(indices.buffer, indices.byteOffset, indices.byteLength);
  const binLen = Math.ceil((posB.byteLength + idxB.byteLength) / 4) * 4;
  const bin = new Uint8Array(binLen);
  bin.set(posB, 0);
  bin.set(idxB, posB.byteLength);
  const json = JSON.stringify({
    asset: { version: "2.0" },
    buffers: [{ byteLength: binLen }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: posB.byteLength },
      { buffer: 0, byteOffset: posB.byteLength, byteLength: idxB.byteLength },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: positions.length / 3, type: "VEC3" },
      { bufferView: 1, componentType: 5125, count: indices.length, type: "SCALAR" },
    ],
    meshes: [{ name: "tri", primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
  });
  let jBytes = new TextEncoder().encode(json);
  const jPad = Math.ceil(jBytes.length / 4) * 4;
  const jChunk = new Uint8Array(jPad).fill(0x20);
  jChunk.set(jBytes);
  const total = 12 + 8 + jPad + 8 + binLen;
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, total, true);
  dv.setUint32(12, jPad, true);
  dv.setUint32(16, 0x4e4f534a, true);
  out.set(jChunk, 20);
  const bo = 20 + jPad;
  dv.setUint32(bo, binLen, true);
  dv.setUint32(bo + 4, 0x004e4942, true);
  out.set(bin, bo + 8);
  return out;
};

const buildKtx2 = (w: number, h: number, vkFormat: number, colorModel: number, payload: Uint8Array) => {
  const dfdOff = 80 + 24;
  const dataOff = dfdOff + 16;
  const out = new Uint8Array(dataOff + payload.length);
  const dv = new DataView(out.buffer);
  out.set([0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  dv.setUint32(12, vkFormat, true);
  dv.setUint32(16, 1, true);
  dv.setUint32(20, w, true);
  dv.setUint32(24, h, true);
  dv.setUint32(28, 0, true);
  dv.setUint32(32, 0, true);
  dv.setUint32(36, 1, true);
  dv.setUint32(40, 1, true);
  dv.setUint32(44, 0, true);
  dv.setUint32(48, dfdOff, true);
  dv.setUint32(52, 16, true);
  dv.setUint32(80, dataOff, true);
  dv.setUint32(88, payload.length, true);
  dv.setUint32(96, payload.length, true);
  out[dfdOff + 12] = colorModel;
  out[dfdOff + 14] = 2; // sRGB transfer
  out.set(payload, dataOff);
  return out;
};

const buildAdaptiveRleHdr = (w: number, h: number, r: number, g: number, b: number, e: number) => {
  const head = new TextEncoder().encode(`#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${h} +X ${w}\n`);
  const scanline = new Uint8Array([2, 2, (w >> 8) & 255, w & 255, 128 + w, r, 128 + w, g, 128 + w, b, 128 + w, e]);
  const out = new Uint8Array(head.length + h * scanline.length);
  out.set(head, 0);
  for (let y = 0; y < h; y++) out.set(scanline, head.length + y * scanline.length);
  return out;
};

const readCenterPixel = async (device: GPUDevice, tex: GPUTexture) => {
  const buf = device.createBuffer({ size: 256 * 2, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const enc = device.createCommandEncoder();
  enc.copyTextureToBuffer({ texture: tex, origin: [0, 0, 0] }, { buffer: buf, bytesPerRow: 256 }, [2, 1]);
  device.queue.submit([enc.finish()]);
  await buf.mapAsync(GPUMapMode.READ);
  const copy = new Uint8Array(buf.getMappedRange()).slice();
  buf.unmap();
  buf.destroy();
  return [Array.from(copy.subarray(0, 4)), Array.from(copy.subarray(4, 8))];
};

let readyDevice!: GPUDevice;
mount(app, ({ device }) => {
  readyDevice = device;
  return { draw() {} };
}, {
  adaptive: false,
  onError: (e) => errors.push(`${e.kind}: ${e.message}`),
});

(globalThis as any).runAssetTests = async () => {
  while (!readyDevice) await new Promise((r) => setTimeout(r, 10));
  const device = readyDevice;
  const results: Record<string, unknown> = {};
  const rt = device.createTexture({
    size: [2, 1],
    format: "rgba8unorm",
    usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
  });
  const rtView = rt.createView();

  // R1 + V1: GLB -> gltfToBin -> uploadBinMesh -> render with BIN_VERTEX_LAYOUT + unpackBinPosition
  {
    const glb = buildGlb(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), new Uint32Array([0, 1, 2]));
    const gltf = await parseGltf(glb);
    const bin = gltfToBin(gltf);
    const gpu = uploadBinMesh(device, bin, "v1");
    const mod = device.createShaderModule({
      code: `${unpackBinPosition}
struct B { bmin: vec4f, bmax: vec4f }
@group(0) @binding(0) var<uniform> b: B;
@vertex fn vs(@location(0) pos: vec4f, @location(1) _n: vec4f, @location(2) _uv: vec2f) -> @builtin(position) vec4f {
  return vec4f(unpackBinPosition(pos, b.bmin.xyz, b.bmax.xyz), 1.0);
}
@fragment fn fs() -> @location(0) vec4f { return vec4f(0.2, 0.8, 0.4, 1.0); }`,
    });
    const pipe = device.createRenderPipeline({
      layout: "auto",
      vertex: { module: mod, buffers: [BIN_VERTEX_LAYOUT] },
      fragment: { module: mod, targets: [{ format: "rgba8unorm" }] },
    });
    const ubo = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(ubo, 0, new Float32Array([...gpu.min, 0, ...gpu.max, 0]));
    const bg = bindGroup(device, pipe.getBindGroupLayout(0), [ubo]);
    const enc = device.createCommandEncoder();
    const pass = enc.beginRenderPass({ colorAttachments: [{ view: rtView, loadOp: "clear", clearValue: [0, 0, 0, 1], storeOp: "store" }] });
    pass.setPipeline(pipe);
    pass.setBindGroup(0, bg);
    pass.setVertexBuffer(0, gpu.vertexBuffer);
    pass.setIndexBuffer(gpu.indexBuffer, "uint32");
    pass.drawIndexed(gpu.indexCount);
    pass.end();
    device.queue.submit([enc.finish()]);
    const [p0] = await readCenterPixel(device, rt);
    gpu.vertexBuffer.destroy(); gpu.indexBuffer.destroy(); ubo.destroy();
    if (p0[1] < 190 || p0[0] > 70) throw new Error(`V1 pixel mismatch: ${p0}`);
    results.v1 = { pixel: p0 };
  }

  // V2: 100k-triangle .bin upload + draw on real GPU (< 200 ms)
  {
    const tris = 100_000;
    const verts = 50_002;
    const positions = new Float32Array(verts * 3);
    for (let i = 0; i < verts; i++) {
      positions[i * 3] = (i % 256) / 255 * 2 - 1;
      positions[i * 3 + 1] = Math.floor(i / 256) / 200 * 2 - 1;
    }
    const indices = new Uint32Array(tris * 3);
    for (let i = 0; i < tris; i++) {
      indices[i * 3] = i % verts;
      indices[i * 3 + 1] = (i + 1) % verts;
      indices[i * 3 + 2] = (i + 2) % verts;
    }
    const bin = encodeBinMesh({ positions, indices });
    const t0 = performance.now();
    const gpu = uploadBinMesh(device, bin, "v2");
    const mod = device.createShaderModule({
      code: `@vertex fn vs(@location(0) p: vec4f) -> @builtin(position) vec4f { return vec4f(p.xy * 2.0 - 1.0, 0.5, 1.0); }
@fragment fn fs() -> @location(0) vec4f { return vec4f(1.0); }`,
    });
    const pipe = device.createRenderPipeline({
      layout: "auto",
      vertex: { module: mod, buffers: [BIN_VERTEX_LAYOUT] },
      fragment: { module: mod, targets: [{ format: "rgba8unorm" }] },
    });
    const enc = device.createCommandEncoder();
    const pass = enc.beginRenderPass({ colorAttachments: [{ view: rtView, loadOp: "clear", clearValue: [0, 0, 0, 1], storeOp: "store" }] });
    pass.setPipeline(pipe);
    pass.setVertexBuffer(0, gpu.vertexBuffer);
    pass.setIndexBuffer(gpu.indexBuffer, "uint32");
    pass.drawIndexed(gpu.indexCount);
    pass.end();
    device.queue.submit([enc.finish()]);
    await device.queue.onSubmittedWorkDone();
    const ms = performance.now() - t0;
    gpu.vertexBuffer.destroy(); gpu.indexBuffer.destroy();
    if (ms >= 200) throw new Error(`V2 100k tris took ${ms.toFixed(1)} ms (>= 200 ms)`);
    results.v2 = { tris, bytes: bin.byteLength, ms: Number(ms.toFixed(2)) };
  }

  // R3: texture array (sRGB + linear) with GPU render-pass mips
  {
    const makeCanvas = (color: string) => {
      const c = new OffscreenCanvas(64, 64);
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 64, 64);
      return c;
    };
    const arrSrgb = await loadTextureArray(device, [makeCanvas("#ff0000"), makeCanvas("#0000ff")], { srgb: true, mips: true });
    const arrLin = await loadTextureArray(device, [makeCanvas("#00ff00"), makeCanvas("#ffffff")], { srgb: false, mips: true });
    const mod = device.createShaderModule({
      code: `${fullscreenVS}
@group(0) @binding(0) var arr: texture_2d_array<f32>;
@group(0) @binding(1) var s: sampler;
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let layer = select(0, 1, p.x > 1.0);
  return textureSampleLevel(arr, s, vec2f(0.5), layer, 2.0);
}`,
    });
    const pipe = device.createRenderPipeline({
      layout: "auto",
      vertex: { module: mod, entryPoint: "vs" },
      fragment: { module: mod, entryPoint: "fs", targets: [{ format: "rgba8unorm" }] },
    });
    const bgl = pipe.getBindGroupLayout(0);
    const samp = device.createSampler({ magFilter: "linear", minFilter: "linear", mipmapFilter: "linear" });
    const enc = device.createCommandEncoder();
    fullscreenPass(enc, rtView, pipe, bindGroup(device, bgl, [arrSrgb.createView({ dimension: "2d-array" }), samp]));
    device.queue.submit([enc.finish()]);
    const [p0, p1] = await readCenterPixel(device, rt);
    const enc2 = device.createCommandEncoder();
    fullscreenPass(enc2, rtView, pipe, bindGroup(device, bgl, [arrLin.createView({ dimension: "2d-array" }), samp]));
    device.queue.submit([enc2.finish()]);
    const [l0] = await readCenterPixel(device, rt);
    arrSrgb.destroy(); arrLin.destroy();
    if (p0[0] < 240 || p1[2] < 240 || l0[1] < 240) throw new Error(`R3 pixel mismatch: ${p0} ${p1} ${l0}`);
    results.r3 = { srgb: [p0, p1], linear: l0 };
  }

  // R4 + V3: KTX2 raw + pluggable Basis transcoder on real GPU
  {
    const fmt = pickCompressedFormat(device, true);
    const isBc = fmt === "bc7-rgba-unorm-srgb";
    const block = new Uint8Array(16).fill(0xff);
    block[0] = 0x40; // valid non-reserved BC7 mode 6 block
    const rawPayload = isBc ? block : new Uint8Array(4 * 4 * 4).fill(200);
    const rawKtx = buildKtx2(4, 4, isBc ? 146 : 43, 0, rawPayload);
    const tRaw = await loadKtx2Texture(device, rawKtx, { label: "ktx-raw" });
    const uastcKtx = buildKtx2(4, 4, 0, 166, new Uint8Array([1, 2, 3, 4]));
    let transcoderCalled = false;
    const tTrans = await loadKtx2Texture(device, uastcKtx, {
      label: "ktx-uastc",
      transcoder: async (_ktx, targetFmt) => {
        transcoderCalled = true;
        if (targetFmt !== fmt) throw new Error(`unexpected format ${targetFmt}`);
        return [rawPayload];
      },
    });
    const kMod = device.createShaderModule({
      code: `${fullscreenVS}
@group(0) @binding(0) var t: texture_2d<f32>;
@group(0) @binding(1) var s: sampler;
@fragment fn fs() -> @location(0) vec4f { return textureSampleLevel(t, s, vec2f(0.5), 0.0); }`,
    });
    const kPipe = device.createRenderPipeline({
      layout: "auto",
      vertex: { module: kMod, entryPoint: "vs" },
      fragment: { module: kMod, entryPoint: "fs", targets: [{ format: "rgba8unorm" }] },
    });
    const kSamp = device.createSampler({ magFilter: "linear", minFilter: "linear" });
    const kEnc = device.createCommandEncoder();
    fullscreenPass(kEnc, rtView, kPipe, bindGroup(device, kPipe.getBindGroupLayout(0), [tRaw.createView(), kSamp]));
    device.queue.submit([kEnc.finish()]);
    await device.queue.onSubmittedWorkDone();
    const ratio1 = ktx2GpuByteSize(512, 512, "rgba8unorm", 1) / ktx2GpuByteSize(512, 512, "bc7-rgba-unorm", 1);
    const ratioChain = ktx2GpuByteSize(512, 512, "rgba8unorm", 10) / ktx2GpuByteSize(512, 512, "bc7-rgba-unorm", 10);
    tRaw.destroy(); tTrans.destroy();
    if (!transcoderCalled || ratio1 !== 4 || ratioChain <= 3.999) throw new Error(`R4/V3 failed: fmt=${fmt} r1=${ratio1} rc=${ratioChain}`);
    results.r4 = { format: fmt, transcoderCalled, ratio1, ratioChain: Number(ratioChain.toFixed(4)) };
  }

  // R6: RGBE adaptive-RLE .hdr -> rgba16float (> 1.0 HDR values survive)
  {
    const hdr = buildAdaptiveRleHdr(16, 16, 128, 64, 0, 131); // (4.0, 2.0, 0.0)
    const tex = uploadHdrTexture(device, hdr, { label: "hdr-test" });
    const mod = device.createShaderModule({
      code: `${fullscreenVS}
@group(0) @binding(0) var t: texture_2d<f32>;
@group(0) @binding(1) var s: sampler;
@fragment fn fs() -> @location(0) vec4f { return vec4f(textureSampleLevel(t, s, vec2f(0.5), 0.0).rgb * 0.25, 1.0); }`,
    });
    const pipe = device.createRenderPipeline({
      layout: "auto",
      vertex: { module: mod, entryPoint: "vs" },
      fragment: { module: mod, entryPoint: "fs", targets: [{ format: "rgba8unorm" }] },
    });
    const samp = device.createSampler({ magFilter: "linear", minFilter: "linear" });
    const enc = device.createCommandEncoder();
    fullscreenPass(enc, rtView, pipe, bindGroup(device, pipe.getBindGroupLayout(0), [tex.createView(), samp]));
    device.queue.submit([enc.finish()]);
    const [p0] = await readCenterPixel(device, rt);
    tex.destroy();
    if (p0[0] < 245 || p0[1] < 120 || p0[1] > 136 || p0[2] > 5) throw new Error(`R6 HDR pixel mismatch: ${p0}`);
    results.r6 = { pixel: p0 };
  }

  // R7: lazy section loader via IntersectionObserver + preloader progress
  {
    const preloader = createPreloader();
    const el = document.getElementById("lazy")!;
    const loader = createSectionLoader(preloader, {
      sec1: { load: async (report) => { report(0.5); await new Promise((r) => setTimeout(r, 20)); return "ok"; } },
    });
    const stop = loader.observe(el, "sec1");
    if (loader.status("sec1") !== "idle") throw new Error("R7 should start idle");
    el.scrollIntoView();
    await preloader.done;
    stop();
    if (loader.status("sec1") !== "ready" || preloader.progress.ratio !== 1) throw new Error(`R7 failed: ${loader.status("sec1")} ${preloader.progress.ratio}`);
    results.r7 = { status: loader.status("sec1"), ratio: preloader.progress.ratio };
  }

  rt.destroy();
  await device.queue.onSubmittedWorkDone();
  if (errors.length) throw new Error(`GPU errors: ${errors.join("; ")}`);
  return results;
};
if (location.search.includes("run")) {
  const out = document.getElementById("out")!;
  (globalThis as any).runAssetTests().then((r: unknown) => (out.textContent = JSON.stringify(r, null, 2)), (e: Error) => (out.textContent = `FAILED ${e.message}`));
}
