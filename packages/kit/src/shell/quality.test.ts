import test from "node:test";
import assert from "node:assert/strict";
import { createQuality } from "./quality.ts";

const run = (q: ReturnType<typeof createQuality>, ms: number, seconds: number) => {
  let changed: number | undefined;
  for (let t = 0; t < seconds * 1000; t += ms) if (q.sample(ms) && changed === undefined) changed = t + ms;
  return changed;
};

test("steps down within 2 s under load, back up at 60 Hz after load stops", () => {
  const q = createQuality({ degrade: ["Bloom"] });
  assert.equal(run(q, 16.7, 2), undefined);
  const down = run(q, 40, 1.5);
  assert.ok(down !== undefined && down <= 2000, `down at ${down}`);
  assert.equal(q.state.degraded, true);
  assert.equal(q.state.scale, 0.85);
  assert.equal(run(q, 20, 4), undefined);
  assert.ok(run(q, 16.7, 4)! <= 4000);
  assert.equal(q.state.level, 0);
});

test("resolution first, then degrade steps, capped", () => {
  const q = createQuality({ scales: [1, 0.5], degrade: ["A", "B"] });
  run(q, 50, 20);
  assert.deepEqual(q.state, { level: 3, scale: 0.5, disabledSteps: ["A", "B"], degraded: true });
});

test("no oscillation between thresholds", () => {
  const q = createQuality();
  run(q, 40, 2);
  const level = q.state.level;
  assert.equal(run(q, 20, 10), undefined);
  assert.equal(q.state.level, level);
});
