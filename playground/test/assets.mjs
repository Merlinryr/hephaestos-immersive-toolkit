// Real-GPU WebGPU verification for M05 (R1-R7, V1-V3).
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { build, preview } from "vite";
import { parseBinMesh } from "@hephaestos/kit/assets/mesh";

const root = fileURLToPath(new URL("..", import.meta.url));
const cli = fileURLToPath(new URL("../../packages/kit/dist/assets/cli.js", import.meta.url));

// R2 CLI end-to-end check on temp .glb -> .bin
const tmp = mkdtempSync(join(tmpdir(), "hephaestos-m05-"));
try {
  const pos = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const idx = new Uint32Array([0, 1, 2]);
  const posB = new Uint8Array(pos.buffer);
  const idxB = new Uint8Array(idx.buffer);
  const binLen = posB.length + idxB.length;
  const bin = new Uint8Array(binLen);
  bin.set(posB, 0);
  bin.set(idxB, posB.length);
  const json = JSON.stringify({
    asset: { version: "2.0" },
    buffers: [{ byteLength: binLen }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: posB.length },
      { buffer: 0, byteOffset: posB.length, byteLength: idxB.length },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 3, type: "VEC3" },
      { bufferView: 1, componentType: 5125, count: 3, type: "SCALAR" },
    ],
    meshes: [{ name: "tri", primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
  });
  const jBytes = new TextEncoder().encode(json);
  const jPad = Math.ceil(jBytes.length / 4) * 4;
  const jChunk = new Uint8Array(jPad).fill(0x20);
  jChunk.set(jBytes);
  const total = 12 + 8 + jPad + 8 + binLen;
  const glb = new Uint8Array(total);
  const dv = new DataView(glb.buffer);
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, total, true);
  dv.setUint32(12, jPad, true);
  dv.setUint32(16, 0x4e4f534a, true);
  glb.set(jChunk, 20);
  dv.setUint32(20 + jPad, binLen, true);
  dv.setUint32(24 + jPad, 0x004e4942, true);
  glb.set(bin, 28 + jPad);
  const inFile = join(tmp, "tri.glb");
  const outFile = join(tmp, "tri.bin");
  writeFileSync(inFile, glb);
  execFileSync(process.execPath, [cli, inFile, outFile], { stdio: "pipe" });
  const parsed = parseBinMesh(readFileSync(outFile));
  if (parsed.vertexCount !== 3 || parsed.indexCount !== 3) throw new Error(`R2 CLI bad counts: ${parsed.vertexCount}/${parsed.indexCount}`);
  console.log(`ok   R2 CLI hephaestos-mesh: ${readFileSync(outFile).byteLength} bytes (3 verts, 3 indices)`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

await build({ root, logLevel: "warn" });
const server = await preview({ root, preview: { port: 0, open: false } });
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-webgpu", "--enable-features=Vulkan", "--ignore-gpu-blocklist", "--use-angle=d3d11"],
});

try {
  const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
  const errors = [];
  page.on("console", (m) => m.type() === "error" && !m.text().includes("favicon") && !m.text().startsWith("Failed to load resource") && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`${base}experiments/assets/`);
  await page.waitForFunction(() => typeof globalThis.runAssetTests === "function", null, { timeout: 15000 });
  const res = await page.evaluate(() => globalThis.runAssetTests());
  if (errors.length) throw new Error(`Console/GPU errors: ${errors.join("; ")}`);
  for (const [k, v] of Object.entries(res)) console.log(`ok   ${k.toUpperCase()} ${JSON.stringify(v)}`);
} finally {
  await browser.close();
  await server.close();
}
