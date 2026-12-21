import assert from "node:assert/strict";
import test from "node:test";
import { hash, noise } from "../wgsl/index.ts";
import { parseGraph } from "../graph/index.ts";
import type { PointerState } from "../input/pointer.ts";
import { fluidDispatch, fluidShader, fluidSize, pointerSplat } from "./fluid.ts";
import { particleDispatch, particlesRenderShader, particlesUpdateShader } from "./particles.ts";

const checkWgsl = (src: string) => {
  for (const [o, c] of ["{}", "()", "[]"]) assert.equal(src.split(o).length, src.split(c).length, `unbalanced ${o}`);
  const names = [...src.matchAll(/\bfn\s+(\w+)/g)].map((m) => m[1]);
  assert.equal(new Set(names).size, names.length, `duplicate fn in ${names}`);
};

test("sim shaders are balanced with unique fns", () => {
  checkWgsl(fluidShader);
  checkWgsl(particlesUpdateShader);
  checkWgsl(particlesRenderShader);
  assert.ok(particlesUpdateShader.includes(hash) && particlesUpdateShader.includes(noise));
});

test("dispatch counts cover every cell and particle", () => {
  assert.deepEqual(fluidSize(1920, 1080, 0.25), [480, 270]);
  assert.deepEqual(fluidSize(10, 10, 0.25), [8, 8]);
  assert.deepEqual(fluidDispatch(480, 270), [60, 34]);
  assert.equal(particleDispatch(65536), 1024);
  assert.equal(particleDispatch(65), 2);
});

test("pointer splat maps normalized pointer to uv", () => {
  const p = { x: 0, y: -1, vx: 0, vy: 0, press: "up" } as PointerState;
  assert.equal(pointerSplat(p, [1, 0, 0]), undefined);
  assert.deepEqual(pointerSplat({ ...p, press: "down", vx: 2 }, [1, 0, 0]), { x: 0.5, y: 0, dx: 1, dy: 0, color: [1, 0, 0] });
});

test("Fluid and Particles graph nodes feed timeScale and settings", () => {
  const g = parseGraph({
    version: 1,
    nodes: [
      { name: "time", type: "Clock", timeScale: 0.5 },
      { name: "fluid", type: "Fluid" },
      { name: "particles", type: "Particles", input: "fluid" },
      { name: "main", type: "Renderer", input: "particles", clock: "time", stages: { update: [{ name: "Fluid", timeScale: 2 }, { name: "Particles", after: ["Fluid"] }] } },
    ],
    output: "main",
    settings: { curl: 30 },
  }, ["Fluid", "Particles"]);
  assert.deepEqual(g.chain, ["fluid", "particles", "main"]);
  assert.deepEqual(g.stages.update, [{ name: "Fluid", timeScale: 1 }, { name: "Particles", timeScale: 0.5 }]);
  assert.equal(g.settings.curl, 30);
});
