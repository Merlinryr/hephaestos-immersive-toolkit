import test from "node:test";
import assert from "node:assert/strict";

test("dist modules import without DOM", async () => {
  for (const m of ["shell/index", "utils/index", "graph/index", "debug/index", "installation/index", "preload/index", "assets/index", "assets/mesh", "assets/texture", "assets/ktx2", "assets/gltf", "assets/hdr", "assets/section", "wgsl/index", "wgsl/film", "wgsl/noise-texture", "wgsl/wind", "passes/index", "passes/mipchain", "passes/bloom", "passes/grade", "passes/timing", "passes/taa", "passes/shadow", "passes/fog", "passes/ao", "passes/dof", "stylized/light", "stylized/surface", "stylized/outline", "stylized/brush", "sim/fluid", "sim/particles"]) await assert.doesNotReject(import(`../dist/${m}.js`));
});
