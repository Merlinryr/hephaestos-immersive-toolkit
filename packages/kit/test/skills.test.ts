import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import proc from "node:process";

const kitRoot = fileURLToPath(new URL("..", import.meta.url));
const skillsRoot = join(kitRoot, "skills");
const rulesPath = join(kitRoot, "rules", "hephaestos.md");
const expectedSkills = ["gpu-gems", "graphics-glossary", "hephaestos-workflow", "shader-craft"];

test("kit package.json ships bin, rules, skills, and hephaestos-skills", () => {
  const pkg = JSON.parse(readFileSync(join(kitRoot, "package.json"), "utf8")) as {
    files: string[];
    bin: Record<string, string>;
  };
  for (const entry of ["bin", "rules", "skills"]) assert.ok(pkg.files.includes(entry), `missing files entry: ${entry}`);
  assert.equal(pkg.bin["hephaestos-skills"], "./bin/skills.mjs");
  assert.ok(existsSync(join(kitRoot, "bin", "skills.mjs")));
});

test("rules/hephaestos.md exists and references all four skills", () => {
  assert.ok(existsSync(rulesPath));
  const text = readFileSync(rulesPath, "utf8");
  for (const skill of expectedSkills) assert.ok(text.includes(skill), `rules missing ${skill}`);
});

test("skills have valid frontmatter and bidirectionally valid reference links", () => {
  const dirs = readdirSync(skillsRoot).sort();
  assert.deepEqual(dirs, expectedSkills);

  for (const skill of expectedSkills) {
    const dir = join(skillsRoot, skill);
    const md = readFileSync(join(dir, "SKILL.md"), "utf8");
    const fm = md.match(/^---\r?\n([\s\S]*?)\r?\n---/);
    assert.ok(fm, `${skill}/SKILL.md missing YAML frontmatter`);
    const nameMatch = fm[1].match(/^name:\s*(.+)\s*$/m);
    const descMatch = fm[1].match(/^description:\s*(.+)\s*$/m);
    assert.equal(nameMatch?.[1].trim(), skill, `${skill} frontmatter name mismatch`);
    assert.ok(descMatch?.[1].trim().length, `${skill} missing description`);

    const refsDir = join(dir, "references");
    const refFiles = readdirSync(refsDir).sort();
    const linked = new Set<string>();
    for (const m of md.matchAll(/\(references\/([^)#]+)\)/g)) {
      const target = join(refsDir, m[1]);
      assert.ok(existsSync(target), `${skill}: broken link references/${m[1]}`);
      assert.ok(statSync(target).size > 0, `${skill}: empty reference references/${m[1]}`);
      linked.add(m[1]);
    }
    for (const file of refFiles) {
      assert.ok(linked.has(file), `${skill}: unlinked reference file references/${file}`);
    }
  }
});

test("hephaestos-skills CLI copies skills and guards --rules overwrites", () => {
  const tmp = mkdtempSync(join(tmpdir(), "hph-skills-"));
  try {
    const cli = join(kitRoot, "bin", "skills.mjs");
    const target = join(tmp, "custom-skills");
    const rulesOut = join(tmp, "AGENTS.md");

    execFileSync(proc.execPath, [cli, target, "--rules", rulesOut], { cwd: tmp, encoding: "utf8" });
    for (const skill of expectedSkills) {
      assert.ok(existsSync(join(target, skill, "SKILL.md")), `CLI missing ${skill}/SKILL.md`);
    }
    assert.equal(readFileSync(rulesOut, "utf8"), readFileSync(rulesPath, "utf8"));

    assert.throws(() => {
      execFileSync(proc.execPath, [cli, target, "--rules", rulesOut], { cwd: tmp, encoding: "utf8" });
    });

    execFileSync(proc.execPath, [cli, target, "--rules", rulesOut, "--force"], { cwd: tmp, encoding: "utf8" });
    assert.equal(readFileSync(rulesOut, "utf8"), readFileSync(rulesPath, "utf8"));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("create-hephaestos scaffolds all four skills into .claude/skills", () => {
  const tmp = mkdtempSync(join(tmpdir(), "hph-scaffold-"));
  try {
    const scaffoldCli = fileURLToPath(new URL("../../create-hephaestos/index.mjs", import.meta.url));
    const appDir = join(tmp, "demo-scene");
    execFileSync(proc.execPath, [scaffoldCli, appDir], { cwd: tmp, encoding: "utf8" });
    for (const skill of expectedSkills) {
      assert.ok(existsSync(join(appDir, ".claude", "skills", skill, "SKILL.md")), `scaffold missing ${skill}`);
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
