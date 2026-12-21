import test from "node:test";
import assert from "node:assert/strict";

test("dist modules import without DOM", async () => {
  for (const m of ["shell", "utils", "graph", "debug", "preload"]) await assert.doesNotReject(import(`../dist/${m}/index.js`));
});
