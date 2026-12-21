import test from "node:test";
import assert from "node:assert/strict";
import { rectToView, scrollProgress, viewVisible } from "./index.ts";

const canvas = { left: 0, top: 0, width: 200, height: 100 };

test("rectToView: inside, y flip", () => {
  const v = rectToView({ left: 0, top: 0, width: 100, height: 50 }, canvas);
  assert.deepEqual([v.left, v.right, v.top, v.bottom], [-1, 0, 1, 0]);
  assert.deepEqual([v.cx, v.cy, v.w, v.h], [-0.5, 0.5, 1, 1]);
});

test("rectToView: offset canvas", () => {
  const v = rectToView({ left: 100, top: 45, width: 100, height: 50 }, { left: 50, top: 20, width: 200, height: 100 });
  assert.deepEqual([v.cx, v.cy], [0, 0]);
});

test("rectToView: partly and fully outside", () => {
  const part = rectToView({ left: 150, top: 0, width: 100, height: 100 }, canvas);
  assert.equal(part.right, 1.5);
  assert.ok(viewVisible(part));
  assert.ok(!viewVisible(rectToView({ left: 0, top: 150, width: 50, height: 50 }, canvas)));
});

test("scrollProgress: before, during, after, clamp", () => {
  assert.equal(scrollProgress({ left: 0, top: 800, width: 0, height: 200 }, 800), 0);
  assert.equal(scrollProgress({ left: 0, top: 900, width: 0, height: 200 }, 800), 0);
  assert.equal(scrollProgress({ left: 0, top: 300, width: 0, height: 200 }, 800), 0.5);
  assert.equal(scrollProgress({ left: 0, top: -200, width: 0, height: 200 }, 800), 1);
  assert.equal(scrollProgress({ left: 0, top: -500, width: 0, height: 200 }, 800), 1);
});
