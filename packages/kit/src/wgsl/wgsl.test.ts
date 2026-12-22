import assert from "node:assert/strict";
import test from "node:test";
import * as w from "./index.ts";
import { filmLookup } from "./film.ts";
import { noiseTexture } from "./noise-texture.ts";

const all = [...Object.values(w), filmLookup, noiseTexture].join("\n");

test("exports are non-empty strings", () => {
  for (const v of Object.values(w)) assert.ok(typeof v === "string" && v.trim().length > 0);
});

test("no duplicate fn declarations", () => {
  const names = [...all.matchAll(/\bfn\s+(\w+)/g)].map((m) => m[1]);
  assert.equal(new Set(names).size, names.length);
});

test("balanced braces and parens", () => {
  for (const [o, c] of ["{}", "()"]) assert.equal(all.split(o).length, all.split(c).length);
});
