import test from "node:test";
import assert from "node:assert/strict";
import { damp, smoothVelocity, orbitAngles, orbitEye, parallaxEye, normalize } from "./math.ts";

const close = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} vs ${b}`);

test("damp is frame-rate independent", () => {
  const full = damp(0, 1, 8, 0.2);
  close(damp(damp(0, 1, 8, 0.1), 1, 8, 0.1), full);
  close(damp(1, 1, 8, 0.2), 1);
  assert.equal(damp(0, 1, 8, 0), 0);
});

test("smoothVelocity converges and is frame-rate independent", () => {
  const dx = 0.5;
  const one = smoothVelocity(0, dx, 0.2, 12);
  const half = smoothVelocity(smoothVelocity(0, dx / 2, 0.1, 12), dx / 2, 0.1, 12);
  assert.ok(Math.abs(one - half) < 0.5);
  let v = 0;
  for (let i = 0; i < 200; i++) v = smoothVelocity(v, 0.01, 0.01, 12);
  close(v, 1, 1e-3);
  assert.equal(smoothVelocity(3, 1, 0, 12), 3);
});

test("orbit clamps pitch and maps angles to eye", () => {
  assert.ok(orbitAngles(0, 0, 0, 1e6, 1).pitch < Math.PI / 2);
  close(orbitAngles(0, 0, 100, 0, 0.01).yaw, -1);
  const [x, y, z] = orbitEye([0, 0, 0], 0, 0, 3);
  assert.deepEqual([x, y, z], [0, 0, 3]);
  const [ex, ey, ez] = orbitEye([1, 1, 1], Math.PI / 2, 0, 2);
  close(ex, 3); close(ey, 1); close(ez, 1);
});

test("parallax offsets eye and normalize maps px to -1..1", () => {
  assert.deepEqual(parallaxEye([0, 0, 3], 1, -1, 0.5), [0.5, 0.5, 3]);
  assert.equal(normalize(0, 100), -1);
  assert.equal(normalize(50, 100), 0);
  assert.equal(normalize(100, 100), 1);
  assert.equal(normalize(5, 0), 0);
});
