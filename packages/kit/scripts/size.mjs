import { build } from "esbuild";
import { gzipSync } from "node:zlib";
import { readFileSync } from "node:fs";

const BUDGET = { shell: 3, graph: 1.5, utils: 1.75, wgsl: 2, "wgsl/film": 1, "wgsl/noise-texture": 1.75, "wgsl/wind": 0.5, input: 1.5, dom: 1, debug: 33, installation: 0.75, preload: 1, assets: 7, "assets/mesh": 1.25, "assets/texture": 1.5, "assets/ktx2": 1.5, "assets/gltf": 2, "assets/hdr": 1.25, "assets/section": 0.5, passes: 5.25, "passes/mipchain": 1.25, "passes/bloom": 2.5, "passes/grade": 3, "passes/timing": 0.75, "passes/taa": 2.25, "passes/shadow": 1.75, "passes/fog": 3, "passes/ao": 2.75, "passes/dof": 2.75, "stylized/light": 0.75, "stylized/surface": 0.75, "stylized/outline": 2.25, "stylized/brush": 2.75, "sim/fluid": 3.25, "sim/particles": 3 };
const { exports } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url)));
let fail = false;
for (const [key, { default: file }] of Object.entries(exports)) {
  const name = key.slice(2);
  const { outputFiles } = await build({
    entryPoints: [new URL("../" + file, import.meta.url).pathname.replace(/^\/(\w:)/, "$1")],
    bundle: true, minify: true, write: false, format: "esm",
  });
  const kb = gzipSync(outputFiles[0].contents).length / 1024;
  const max = BUDGET[name];
  const ok = max !== undefined && kb <= max;
  fail ||= !ok;
  console.log(`${ok ? "ok  " : "FAIL"} ${name.padEnd(15)} ${kb.toFixed(2).padStart(6)} KB / ${max ?? "?"} KB`);
}
process.exit(fail ? 1 : 0);
