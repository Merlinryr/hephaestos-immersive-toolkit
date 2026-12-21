// V1 golden frames + V2 timing for every M06 pass. UPDATE=1 rewrites goldens.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { build, preview } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const goldens = new URL("goldens/", import.meta.url);
const PASSES = ["mipchain", "bloom", "grade", "taa", "shadow", "fog", "fog-volumetric", "fluid", "particles", "light-chain"];
const FRAMES = 24, SIZE = 512, TOLERANCE = 2;
mkdirSync(goldens, { recursive: true });

await build({ root, logLevel: "warn" });
const server = await preview({ root, preview: { port: 0, open: false } });
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-webgpu", "--enable-features=Vulkan", "--ignore-gpu-blocklist", "--use-angle=d3d11"],
});

const render = async (page, pass, frames, query = "") => {
  const errors = [];
  page.removeAllListeners("console");
  page.on("console", (m) => m.type() === "error" && !m.text().includes("favicon") && !m.text().startsWith("Failed to load resource") && errors.push(m.text()));
  await page.goto(`${base}experiments/passes/?pass=${pass}&capture${query}`);
  await page.waitForFunction(() => globalThis.capture, null, { timeout: 30000 });
  for (let i = 0; i < frames; i++) await page.evaluate(() => globalThis.capture.frame());
  await page.evaluate(() => new Promise((r) => setTimeout(r, 50)));
  if (errors.length) throw new Error(`${pass}: ${errors.join("\n")}`);
  return page.locator("canvas").screenshot();
};
// mean abs diff (0-255) between two PNGs and std-dev of the first, decoded in the page
const compare = (page, x, y) => page.evaluate(async ([x, y]) => {
  const px = async (b64) => {
    const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
    const c = new OffscreenCanvas(img.width, img.height).getContext("2d");
    c.drawImage(img, 0, 0);
    return c.getImageData(0, 0, img.width, img.height).data;
  };
  const [a, b] = [await px(x), await px(y)];
  if (a.length !== b.length) return { diff: 255, std: 0 };
  let diff = 0, sum = 0, sum2 = 0, n = 0;
  for (let i = 0; i < a.length; i += 4) for (let k = 0; k < 3; k++) {
    diff += Math.abs(a[i + k] - b[i + k]);
    sum += a[i + k]; sum2 += a[i + k] ** 2; n++;
  }
  return { diff: diff / n, std: Math.sqrt(Math.max(sum2 / n - (sum / n) ** 2, 0)) };
}, [x.toString("base64"), y.toString("base64")]);

let failed = 0;
try {
  const page = await browser.newPage({ viewport: { width: SIZE, height: SIZE } });
  for (const pass of PASSES) {
    try {
      const a = await render(page, pass, FRAMES);
      const b = await render(page, pass, FRAMES);
      const repeat = await compare(page, a, b);
      if (repeat.std < 4) throw new Error(`blank output (std ${repeat.std.toFixed(2)})`);
      if (repeat.diff > 0.5) throw new Error(`not deterministic (diff ${repeat.diff.toFixed(3)})`);
      const file = new URL(`${pass}.png`, goldens);
      let golden = "written";
      if (process.env.UPDATE || !existsSync(file)) writeFileSync(file, a);
      else {
        const g = await compare(page, a, readFileSync(file));
        if (g.diff > TOLERANCE) throw new Error(`golden diff ${g.diff.toFixed(3)} > ${TOLERANCE}`);
        golden = `diff ${g.diff.toFixed(3)}`;
      }
      console.log(`ok   ${pass.padEnd(15)} std ${repeat.std.toFixed(1).padStart(5)}  repeat ${repeat.diff.toFixed(3)}  golden ${golden}`);
    } catch (e) {
      failed++;
      console.error(`FAIL ${pass.padEnd(15)} ${e.message}`);
    }
  }
  await page.setViewportSize({ width: 1920, height: 1080 });
  await render(page, "light-chain", 120);
  const info = await page.evaluate(() => ({ ...globalThis.passInfo, timings: { ...globalThis.passInfo.timings } }));
  if (!info.supported) console.log("V2 timing: timestamp-query not supported on this adapter");
  else {
    const { bloom = 0, grade = 0 } = info.timings;
    console.log(`V2 light chain at ${info.width}x${info.height}: ${Object.entries(info.timings).map(([k, v]) => `${k} ${v.toFixed(3)} ms`).join(", ")}; bloom+grade ${(bloom + grade).toFixed(3)} ms`);
  }
  // V2 debug panel DOM check
  if (info.supported) {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto(`${base}experiments/passes/?pass=light-chain&debug`);
    await page.waitForFunction(() => {
      const txt = [...document.querySelectorAll("pre")].map((p) => p.textContent ?? "").join("\n");
      return /bloom\s+\d+\.\d+\s*ms/.test(txt) && /grade\s+\d+\.\d+\s*ms/.test(txt);
    }, null, { timeout: 15000 });
    const dbg = await page.evaluate(() => [...document.querySelectorAll("pre")].map((p) => p.textContent ?? "").join("\n").trim().replace(/\n/g, " | "));
    console.log(`ok   V2 debug panel DOM timings: ${dbg}`);
  }
  // VA1 distinct-looks check across passes
  const bloomPng = readFileSync(new URL("bloom.png", goldens));
  const gradePng = readFileSync(new URL("grade.png", goldens));
  const fogPng = readFileSync(new URL("fog.png", goldens));
  const dGrade = (await compare(page, bloomPng, gradePng)).diff;
  const dFog = (await compare(page, bloomPng, fogPng)).diff;
  if (dGrade <= 10 || dFog <= 10) throw new Error(`VA1 distinct looks too close: bloom-grade=${dGrade.toFixed(2)}, bloom-fog=${dFog.toFixed(2)}`);
  console.log(`ok   VA1 distinct looks: bloom-vs-grade diff ${dGrade.toFixed(2)}, bloom-vs-fog diff ${dFog.toFixed(2)}`);
} finally {
  await browser.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
