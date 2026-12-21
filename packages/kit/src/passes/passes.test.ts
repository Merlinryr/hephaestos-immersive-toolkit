import assert from "node:assert/strict";
import test from "node:test";
import { hash } from "../wgsl/index.ts";
import { fullscreenUvVS } from "../utils/index.ts";
import { bloomShader, bloomSizes } from "./bloom.ts";
import { gradeShader } from "./grade.ts";
import { fogShader } from "./fog.ts";
import { halton23, taaShader } from "./taa.ts";
import { shadowPcf, shadowPcss, snapOrthoLightMatrix } from "./shadow.ts";
import { mipLevels, mipSize } from "./mipchain.ts";
import { createGpuTimer, ticksToMs } from "./timing.ts";

const checkWgsl = (src: string) => {
  for (const [o, c] of ["{}", "()", "[]"]) assert.equal(src.split(o).length, src.split(c).length, `unbalanced ${o}`);
  const names = [...src.matchAll(/\bfn\s+(\w+)/g)].map((m) => m[1]);
  assert.equal(new Set(names).size, names.length, `duplicate fn in ${names}`);
};

test("pass shaders are balanced with unique fns", () => {
  for (const s of [bloomShader, gradeShader, fogShader, taaShader]) checkWgsl(fullscreenUvVS + s);
  checkWgsl(hash + shadowPcf + shadowPcss);
});

test("halton23 jitter stays in [-0.5, 0.5) and cycles every 8 frames", () => {
  const seen = new Set<string>();
  for (let f = 0; f < 8; f++) {
    const [x, y] = halton23(f);
    assert.ok(x >= -0.5 && x < 0.5 && y >= -0.5 && y < 0.5);
    seen.add(`${x},${y}`);
  }
  assert.equal(seen.size, 8);
  assert.deepEqual(halton23(0), halton23(8));
  assert.deepEqual(halton23(0), [0, 1 / 3 - 0.5]);
});

test("snapped light matrix moves in whole texels", () => {
  const radius = 10, size = 1024, texel = (2 * radius) / size;
  const a = snapOrthoLightMatrix([0.3, -1, 0.2], [0, 0, 0], radius, size);
  const b = snapOrthoLightMatrix([0.3, -1, 0.2], [texel * 0.3, 0, 0], radius, size);
  const c = snapOrthoLightMatrix([0.3, -1, 0.2], [5.123, 1.7, -2.2], radius, size);
  assert.deepEqual([a[12] || 0, a[13] || 0], [b[12] || 0, b[13] || 0]);
  for (const i of [12, 13]) {
    const t = (c[i] * radius) / texel;
    assert.ok(Math.abs(t - Math.round(t)) < 1e-3);
  }
  const p = [5.123, 1.7, -2.2, 1];
  const clip = [0, 1, 2].map((r) => p.reduce((s, v, k) => s + c[k * 4 + r] * v, 0));
  assert.ok(Math.abs(clip[0]) < 0.01 && Math.abs(clip[1]) < 0.01 && clip[2] > 0 && clip[2] < 1);
});

test("mip and bloom pyramid sizes", () => {
  assert.equal(mipLevels(1920, 1080), 11);
  assert.equal(mipLevels(1920, 1080, 4), 4);
  assert.deepEqual(mipSize(5, 3, 2), [1, 1]);
  assert.deepEqual(bloomSizes(1920, 1080), [[960, 540], [480, 270], [240, 135], [120, 67], [60, 33]]);
  assert.deepEqual(bloomSizes(3, 3), [[2, 2], [1, 1]]);
});

test("timer converts ns ticks to ms and is a no-op without timestamp-query", () => {
  assert.deepEqual(ticksToMs(new BigInt64Array([100n, 1_600_100n, 5n, 3n]), ["bloom", "grade"]), { bloom: 1.6, grade: 0 });
  const t = createGpuTimer({ features: new Set() } as unknown as GPUDevice);
  assert.equal(t.supported, false);
  assert.equal(t.timestampWrites("x"), undefined);
  let ran = false;
  t.measure({} as GPUCommandEncoder, "x", () => (ran = true));
  assert.ok(ran);
  assert.deepEqual(t.timings, {});
});

test("timer ring reads 1-2 frames late and never reuses a busy slot", async () => {
  const pending: (() => void)[] = [];
  const buffers: { data: BigInt64Array }[] = [];
  const device = {
    features: new Set(["timestamp-query"]),
    createQuerySet: () => ({ destroy() {} }),
    createBuffer: ({ size }: { size: number }) => {
      const b = { data: new BigInt64Array(size / 8), mapAsync: () => new Promise<void>((r) => pending.push(r)), getMappedRange: () => b.data.buffer, unmap() {}, destroy() {} };
      buffers.push(b);
      return b;
    },
  } as unknown as GPUDevice;
  const copies: number[] = [];
  const encoder = {
    beginComputePass: () => ({ end() {} }),
    resolveQuerySet() {},
    copyBufferToBuffer: (_s: unknown, _o: number, dst: { data: BigInt64Array }) => {
      dst.data.set([0n, 2_000_000n]);
      copies.push(buffers.indexOf(dst as never));
    },
  } as unknown as GPUCommandEncoder;
  const t = createGpuTimer(device, 4, 2);
  for (let f = 0; f < 3; f++) {
    t.measure(encoder, "bloom", () => {});
    t.resolve(encoder);
    t.read();
  }
  assert.deepEqual(copies, [1, 2]);
  assert.deepEqual(t.timings, {});
  pending.splice(0).forEach((r) => r());
  await new Promise((r) => setTimeout(r));
  assert.deepEqual(t.timings, { bloom: 2 });
  t.measure(encoder, "bloom", () => {});
  t.resolve(encoder);
  assert.deepEqual(copies, [1, 2, 1]);
});
