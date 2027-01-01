#!/usr/bin/env node
import { cpSync, existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";

const read = (url) => JSON.parse(readFileSync(new URL(url, import.meta.url), "utf8"));
const args = process.argv.slice(2);
const i = args.indexOf("--kit");
const kit = i < 0 ? undefined : args.splice(i, 2)[1];
const [name] = args;
if (!name || (i >= 0 && !kit)) {
  console.error("usage: create-hephaestos <name> [--kit <spec>]");
  process.exit(1);
}

const dir = resolve(name);
if (existsSync(dir)) {
  console.error(`${dir} already exists`);
  process.exit(1);
}
let version;
try { version = read("../kit/package.json").version; } catch { version = read("package.json").version; }

cpSync(new URL("template", import.meta.url), dir, { recursive: true });
renameSync(`${dir}/_gitignore`, `${dir}/.gitignore`);
const packedSkills = new URL("skills", import.meta.url);
const localSkills = new URL("../kit/skills", import.meta.url);
const skillsSource = existsSync(packedSkills) ? packedSkills : existsSync(localSkills) ? localSkills : undefined;
if (!skillsSource) {
  console.error("Could not locate bundled Hephaestos skills.");
  process.exit(1);
}
cpSync(skillsSource, `${dir}/.claude/skills`, { recursive: true });
const file = `${dir}/package.json`;
const pkg = JSON.parse(readFileSync(file, "utf8"));
pkg.name = basename(dir);
pkg.dependencies["hephaestos-core"] = kit ?? `^${version}`;
writeFileSync(file, JSON.stringify(pkg, null, 2) + "\n");
console.log(`Created ${name}\n  cd ${name}\n  pnpm install\n  pnpm dev`);
