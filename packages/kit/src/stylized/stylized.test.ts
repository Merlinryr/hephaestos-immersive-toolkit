import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { aoShader, aoSoftenShader } from "../passes/ao.ts";
import { multisample, setView, VIEW_FLOATS } from "../passes/depth.ts";
import { cocShader, dofShader } from "../passes/dof.ts";
import { fogShader } from "../passes/fog.ts";
import { shadowPcf, shadowPcss } from "../passes/shadow.ts";
import { fullscreenUvVS } from "../utils/index.ts";
import * as chunks from "../wgsl/index.ts";
import { noiseTexture } from "../wgsl/noise-texture.ts";
import { wind, WIND_PERIOD } from "../wgsl/wind.ts";
import { brushShader } from "./brush.ts";
import { rampPixels, stylizedLight } from "./light.ts";
import { outlineShader } from "./outline.ts";
import { paintedSurface } from "./surface.ts";

const check = (code: string) => {
  for (const [open, close] of ["{}", "()", "[]"]) assert.equal(code.split(open).length, code.split(close).length, `unbalanced ${open}`);
  const names = [...code.matchAll(/\bfn\s+(\w+)/g)].map((m) => m[1]);
  assert.equal(new Set(names).size, names.length, `duplicate fn in ${names}`);
};

test("shaders are balanced, and every chunk can go in one module", () => {
  for (const code of [aoShader, aoSoftenShader, cocShader, dofShader, outlineShader, brushShader]) check(fullscreenUvVS + code);
  check([...Object.values(chunks), noiseTexture, wind, shadowPcf, shadowPcss, stylizedLight, paintedSurface].join("\n"));
});

test("the kit does not depend on stylized", () => {
  const src = new URL("../", import.meta.url);
  for (const file of readdirSync(src, { recursive: true, encoding: "utf8" })) {
    if (!file.endsWith(".ts") || file.startsWith("stylized")) continue;
    assert.ok(!/from ".*stylized/.test(readFileSync(new URL(file.replaceAll("\\", "/"), src), "utf8")), file);
  }
});

test("each depth pass can read multisampled depth", () => {
  for (const code of [aoShader, cocShader, fogShader, outlineShader]) {
    assert.ok(multisample(code, true).includes("var depth: texture_depth_multisampled_2d"));
    assert.equal(multisample(code, false), code);
  }
});

test("the view axis comes from the inverse matrix", () => {
  // Camera at (1, 2, 3) that looks along -z: near 1, far infinite, 90 degrees
  const invViewProj = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, -1, -2, -3, -1, 1, 2, 2, 1]);
  const data = new Float32Array(VIEW_FLOATS);
  setView(data, { depth: {} as GPUTextureView, invViewProj, camera: [1, 2, 3] });
  assert.deepEqual([...data.slice(16)].map((v) => v + 0), [1, 2, 3, 0, 0, 0, -1, 0]);
});

test("wind layers move whole noise tiles in one period", () => {
  for (const factor of [0.25, 1.5, 0.0625, 0.1875]) {
    assert.ok(wind.includes(`* ${factor}`), `${factor}`);
    assert.equal((factor * WIND_PERIOD) % 256, 0);
  }
});

test("ramp gives bands or a gradient", () => {
  const stops = [[0, [0, 0, 0]], [1, [1, 1, 1]]] as const;
  const red = (soft: number, x: number) => rampPixels(stops, soft)[x * 4];
  assert.deepEqual([red(0, 0), red(0, 254), red(0, 255)], [0, 0, 255]);
  assert.deepEqual([red(1, 0), red(1, 100), red(1, 255)], [0, 100, 255]);
  assert.equal(rampPixels([[0.5, [1, 0, 0]]])[0], 255);
});
