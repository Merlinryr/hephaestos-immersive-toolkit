// V3: debug panel code may only live in its lazy chunk
import { readFileSync, readdirSync } from "node:fs";

const dir = new URL("../dist/assets/", import.meta.url);
const leaks = readdirSync(dir).filter((f) => !f.startsWith("debug-") && readFileSync(new URL(f, dir), "utf8").includes("export scene.json"));
if (leaks.length) {
  console.error(`debug panel code found in ${leaks.join(", ")}`);
  process.exit(1);
}
console.log("V3 ok: debug panel code only in its lazy chunk");
