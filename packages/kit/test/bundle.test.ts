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
