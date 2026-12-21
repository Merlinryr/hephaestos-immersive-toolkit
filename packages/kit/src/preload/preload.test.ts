import test from "node:test";
import assert from "node:assert/strict";
import { createPreloader } from "./index.ts";

test("weighted progress and done", async () => {
  const p = createPreloader();
  const seen: number[] = [];
  const off = p.onProgress((x) => seen.push(x.ratio));
  let report!: (r: number) => void;
  let finish!: () => void;
  p.track("big", (r) => ((report = r), new Promise<void>((res) => (finish = res))), 3);
  const small = p.track("small", async () => 7);
  assert.equal(await small, 7);
  assert.equal(p.progress.ratio, 0.25);
  report(0.5);
  assert.equal(p.progress.ratio, 0.625);
  off();
  finish();
  await p.done;
  assert.deepEqual(p.progress, { loaded: 4, total: 4, ratio: 1, done: true, items: { big: 1, small: 1 } });
  assert.deepEqual(seen, [0, 0, 0.25, 0.625]);
});

test("failing task rejects done", async () => {
  const p = createPreloader();
  p.track("x", () => Promise.reject(new Error("nope"))).catch(() => {});
  await assert.rejects(p.done, /nope/);
});
