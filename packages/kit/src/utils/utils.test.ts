import test from "node:test";
import assert from "node:assert/strict";
import { clampDelta, hexToRgba, packUniforms, pixelRatio, seededRandom, snapRate, uniformBlock, uniformStruct } from "./index.ts";

test("pixelRatio", () => {
  assert.equal(pixelRatio(100, 100, 3, 1e9), 2);
  assert.equal(pixelRatio(100, 100, 1, 1e9), 1);
  assert.equal(pixelRatio(1000, 1000, 2, 1e6), 1);
  assert.ok(Math.abs(pixelRatio(2000, 1000, 2, 0.5e6) - 0.5) < 1e-9);
});

test("clampDelta", () => {
  assert.equal(clampDelta(5, 0.1), 0.1);
  assert.equal(clampDelta(0.05, 0.1), 0.05);
  assert.equal(clampDelta(-1, 0.1), 0);
});

test("uniformBlock", () => {
  const u = uniformBlock(["a", "b", "c", "d", "e"]);
  assert.equal(u.data.byteLength, 32);
  u.set("e", 7);
  assert.equal(u.data[u.offset.e], 7);
  assert.equal(u.offset.c, 2);
  assert.equal(uniformBlock(["x"]).data.byteLength, 16);
});

test("uniformStruct and packUniforms share one order, widest first", () => {
  const values = { a: 1, b: [2, 3] as [number, number], c: [4, 5, 6, 7] as [number, number, number, number], d: 8 };
  assert.equal(uniformStruct("U", values), "struct U {\n  c: vec4f,\n  b: vec2f,\n  a: f32,\n  d: f32,\n}\n");
  assert.deepEqual([...packUniforms(values)], [4, 5, 6, 7, 2, 3, 1, 8]);
  assert.equal(packUniforms({ a: 1 }).byteLength, 16);
});

test("seededRandom repeats per seed and stays in [0, 1)", () => {
  const a = seededRandom(7), b = seededRandom(7);
  for (let i = 0; i < 100; i++) {
    const x = a();
    assert.equal(x, b());
    assert.ok(x >= 0 && x < 1);
  }
  assert.notEqual(seededRandom(1)(), seededRandom(2)());
});

test("hexToRgba", () => {
  assert.deepEqual(hexToRgba("#ff0033"), [1, 0, 0.2, 1]);
  assert.deepEqual(hexToRgba("#f03"), [1, 0, 0.2, 1]);
  assert.deepEqual(hexToRgba("#f033"), [1, 0, 0.2, 0.2]);
  assert.deepEqual(hexToRgba("ff003300"), [1, 0, 0.2, 0]);
});

test("snapRate", () => {
  const w = (2 * Math.PI) / 4;
  assert.ok(Math.abs(snapRate(1, 4) - w) < 1e-12);
  assert.ok(Math.abs(snapRate(3.2, 4) - 2 * w) < 1e-12);
  assert.equal(snapRate(0.1, 4), 0);
});
