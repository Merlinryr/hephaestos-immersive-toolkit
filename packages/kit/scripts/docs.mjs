// Every module needs a page, and every ts example must compile against the built package.
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = fileURLToPath(new URL("..", import.meta.url));
const tmp = `${root}.docs-check`;
const { exports } = JSON.parse(readFileSync(`${root}package.json`, "utf8"));
const pages = readdirSync(`${root}docs`);
const problems = [...new Set(Object.keys(exports).map((k) => `${k.split("/")[1]}.md`))].filter((p) => !pages.includes(p)).map((p) => `docs/${p} is missing`);

rmSync(tmp, { recursive: true, force: true });
mkdirSync(tmp);
try {
  const files = pages.flatMap((page) =>
    [...readFileSync(`${root}docs/${page}`, "utf8").matchAll(/```ts\r?\n(.*?)```/gs)].map(([, code], i) => {
      const file = `${tmp}/${page}.${i + 1}.ts`;
      writeFileSync(file, `${code}\nexport {};\n`);
      return file;
    }));
  const program = ts.createProgram(files, {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler,
    lib: ["lib.es2022.d.ts", "lib.dom.d.ts", "lib.dom.iterable.d.ts"], types: ["@webgpu/types"], strict: true, noEmit: true, skipLibCheck: true,
  });
  for (const { file, start, messageText } of ts.getPreEmitDiagnostics(program)) {
    const at = file ? `${file.fileName.split("/").pop()}:${file.getLineAndCharacterOfPosition(start).line + 1} ` : "";
    problems.push(at + ts.flattenDiagnosticMessageText(messageText, "\n"));
  }
  console.log(`docs: ${pages.length} pages, ${files.length} examples, ${problems.length} problems`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
