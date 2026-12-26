import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";

test("graph bundle excludes shell", async () => {
  const entry = new URL("../dist/graph/index.js", import.meta.url).pathname.replace(/^\/(\w:)/, "$1");
  const { outputFiles } = await build({
    stdin: { contents: `import { parseGraph } from ${JSON.stringify(entry)}; console.log(parseGraph)`, resolveDir: "." },
    bundle: true,
    write: false,
    format: "esm",
    treeShaking: true,
  });
  assert.ok(!outputFiles[0].text.includes("requestAdapter"));
});

test("shell bundle excludes debug panel", async () => {
  const entry = new URL("../dist/shell/index.js", import.meta.url).pathname.replace(/^\/(\w:)/, "$1");
  const { outputFiles } = await build({ entryPoints: [entry], bundle: true, write: false, format: "esm" });
  assert.ok(!outputFiles[0].text.includes("export scene.json"));
});

test("light passes bundle excludes heavy passes and sims (R8)", async () => {
  const dist = (f: string) => JSON.stringify(new URL(`../dist/${f}.js`, import.meta.url).pathname.replace(/^\/(\w:)/, "$1"));
  for (const contents of [`export * from ${dist("passes/index")}`, `export { createBloom } from ${dist("passes/bloom")}; export { createGrade } from ${dist("passes/grade")}`]) {
    const { outputFiles } = await build({ stdin: { contents, resolveDir: "." }, bundle: true, write: false, format: "esm" });
    const text = outputFiles[0].text;
    for (const marker of ["catmullRom", "shadowPcss", "henyeyGreenstein", "advectDye", "particlesUpdate", "curlNoise", "viewDepth", "rampLight", "BrushU"]) assert.ok(!text.includes(marker), marker);
  }
});
