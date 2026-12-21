import test from "node:test";
import assert from "node:assert/strict";

test("dist modules import without DOM", async () => {
  for (const m of ["shell/index", "utils/index", "graph/index", "debug/index", "preload/index", "assets/index", "assets/mesh", "assets/texture", "assets/ktx2", "assets/gltf", "assets/hdr", "assets/section"]) await assert.doesNotReject(import(`../dist/${m}.js`));
});
