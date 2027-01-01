#!/usr/bin/env node
import { cpSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const skillsDir = fileURLToPath(new URL("../skills", import.meta.url));
const rulesFile = fileURLToPath(new URL("../rules/hephaestos.md", import.meta.url));
const skills = readdirSync(skillsDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();

const args = process.argv.slice(2);
if (args.includes("--help") || args.includes("-h")) {
  console.log("usage: hephaestos-skills [target-dir] [--rules [file]] [--force] [--list]");
  process.exit(0);
}
if (args.includes("--list")) {
  console.log(`skills (${skillsDir}):\n${skills.map((s) => `  - ${s}`).join("\n")}\nrules: ${rulesFile}`);
  process.exit(0);
}

const force = args.includes("--force");
const rulesIndex = args.indexOf("--rules");
let rulesTarget;
if (rulesIndex >= 0) {
  const next = args[rulesIndex + 1];
  const hasValue = next && !next.startsWith("-");
  rulesTarget = resolve(hasValue ? next : "AGENTS.md");
  args.splice(rulesIndex, hasValue ? 2 : 1);
}
const targetArg = args.find((a) => !a.startsWith("-"));
const targetDir = resolve(targetArg ?? ".claude/skills");

if (rulesTarget && existsSync(rulesTarget) && !force) {
  console.error(`${rulesTarget} already exists. Pass --force to overwrite, or reference @node_modules/hephaestos-core/rules/hephaestos.md.`);
  process.exit(1);
}

mkdirSync(targetDir, { recursive: true });
for (const name of skills) {
  cpSync(join(skillsDir, name), join(targetDir, name), { recursive: true });
}
console.log(`Installed ${skills.length} skills into ${targetDir}: ${skills.join(", ")}`);

if (rulesTarget) {
  mkdirSync(dirname(rulesTarget), { recursive: true });
  cpSync(rulesFile, rulesTarget, { force: true });
  console.log(`Installed rules to ${rulesTarget}`);
}
