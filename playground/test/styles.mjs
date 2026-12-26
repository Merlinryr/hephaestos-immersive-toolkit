// Real-Chrome check: every style compiles, runs without a GPU error and gives its own picture.
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { build, preview } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const shots = process.argv[2];
if (shots) mkdirSync(shots, { recursive: true });
await build({ root, logLevel: "warn" });
const server = await preview({ root, preview: { port: 0, open: false } });
const browser = await chromium.launch({ channel: "chrome", args: ["--enable-unsafe-webgpu", "--ignore-gpu-blocklist"] });
const seen = new Set();
let failed = false;

try {
  for (const style of ["natural", "painted", "cel", "tour"]) {
    const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
    const errors = [];
    page.on("console", (m) => ["error", "warning"].includes(m.type()) && !/favicon|powerPreference/.test(m.location().url + m.text()) && errors.push(m.text()));
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto(`${server.resolvedUrls.local[0]}experiments/styles/${style === "tour" ? "" : `?style=${style}`}`);
    await page.waitForFunction(() => document.body.dataset.status === "running", null, { timeout: 20000 }).catch(() => errors.push("not running"));
    await page.mouse.move(500, 600);
    await page.mouse.move(950, 700, { steps: 20 });
    // The first wipe of the tour runs from 5.0 s to 6.8 s
    if (style === "tour") await page.waitForFunction(() => window.handle.time > 5.85, null, { timeout: 30000 });
    else await page.waitForTimeout(1200);
    const png = await page.screenshot({ path: shots && `${shots}/${style}.png` });
    // A blank canvas compresses to almost nothing
    if (png.length < 200_000) errors.push(`blank picture: ${png.length} bytes`);
    seen.add(createHash("sha1").update(png).digest("hex"));
    const timings = await page.evaluate(() => window.handle.passTimings);
    console.log(errors.length ? "FAIL" : "ok  ", style, JSON.stringify(timings), errors.slice(0, 4).join("\n"));
    failed ||= errors.length > 0;
    await page.close();
  }
  if (seen.size !== 4) { console.log("FAIL two styles give the same picture"); failed = true; }
} finally {
  await browser.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
