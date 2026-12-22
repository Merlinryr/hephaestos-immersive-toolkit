import assert from "node:assert/strict";
import test from "node:test";
import { filmTable } from "./film.ts";

const size = { width: 16, height: 4 };
const texel = (t: Uint8ClampedArray, x: number, y: number) => [...t.subarray((y * size.width + x) * 4, (y * size.width + x) * 4 + 4)];

test("zero thickness is the bare medium at normal incidence", () => {
  const [r, g, b] = texel(filmTable({ film: 1.9, medium: 1.5, maxThickness: 1200, ...size }), 0, 3);
  for (const v of [r, g, b]) assert.ok(Math.abs(v - 255 * 0.2) <= 1);
});

test("a film equal to its medium shows no interference", () => {
  const t = filmTable({ film: 1.5, medium: 1.5, maxThickness: 1200, ...size });
  assert.deepEqual(texel(t, 0, 3), texel(t, 15, 3));
});

test("thickness gives color and grazing angles reflect all light", () => {
  const t = filmTable({ film: 1.9, medium: 1, maxThickness: 1200, ...size });
  const [r, g, b] = texel(t, 5, 3);
  assert.ok(Math.max(r, g, b) - Math.min(r, g, b) > 10);
  assert.ok(texel(t, 5, 0).every((v) => v >= 254));
});
