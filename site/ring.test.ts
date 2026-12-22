import assert from "node:assert/strict";
import { test } from "node:test";
import { ringMesh, TURN, twist } from "./ring.ts";

test("the ring closes without a seam", () => {
  assert.equal(twist(0), 0);
  assert.ok(Math.abs(twist(1) - TURN) < 1e-9);
  assert.ok(Math.abs(twist(-0.2) - (twist(0.8) - TURN)) < 1e-9);
});

test("normals are unit length and agree with the triangles", () => {
  const { positions: p, normals: n, indices } = ringMesh();
  assert.ok(n!.every(Number.isFinite));
  const at = (a: Float32Array, i: number) => [a[3 * i], a[3 * i + 1], a[3 * i + 2]];
  const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  let sign = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((j) => at(p, indices[i + j]));
    const e = b.map((x, j) => x - a[j]), f = c.map((x, j) => x - a[j]);
    const face = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
    const area = Math.hypot(...face);
    if (area < 1e-9) continue;
    const mean = [0, 1, 2].map((k) => [0, 1, 2].reduce((sum, j) => sum + at(n!, indices[i + j])[k], 0));
    const d = dot(face, mean) / area / Math.hypot(...mean);
    sign ||= Math.sign(d);
    assert.ok(d * sign > 0.9, `triangle ${i / 3}: ${d}`);
  }
  assert.ok(Math.abs(Math.hypot(...at(n!, 100)) - 1) < 1e-6);
});
