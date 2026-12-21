import test from "node:test";
import assert from "node:assert/strict";
import { clampDelta, pixelRatio, snapRate, uniformBlock } from "./index.ts";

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

test("snapRate", () => {
  const w = (2 * Math.PI) / 4;
  assert.ok(Math.abs(snapRate(1, 4) - w) < 1e-12);
  assert.ok(Math.abs(snapRate(3.2, 4) - 2 * w) < 1e-12);
  assert.equal(snapRate(0.1, 4), 0);
});
