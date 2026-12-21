#!/usr/bin/env node
import { readFile, writeFile } from "node:fs/promises";
import { parseGltf } from "./gltf.ts";
import { gltfToBin } from "./convert.ts";

const args = process.argv.slice(2);
const flag = args.indexOf("--mesh");
const meshArg = flag >= 0 ? args.splice(flag, 2)[1] : undefined;
const [input, output = input?.replace(/\.(glb|gltf)$/i, "") + ".bin"] = args;
if (!input) {
  console.error("usage: hephaestos-mesh <in.glb|gltf> [out.bin] [--mesh <index|name>]");
  process.exitCode = 1;
} else {
  const dir = input.replace(/[^/\\]*$/, "");
  const gltf = await parseGltf(await readFile(input), { buffer: (uri) => readFile(dir + decodeURIComponent(uri)) });
  const mesh = meshArg === undefined ? 0 : /^\d+$/.test(meshArg) ? +meshArg : meshArg;
  const bin = gltfToBin(gltf, { mesh });
  await writeFile(output, bin);
  console.log(`${output}: ${bin.byteLength} bytes`);
}
