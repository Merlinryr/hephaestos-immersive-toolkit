// Runs the installation build for a number of hours and logs memory and frame time (V2).
// node test/soak.mjs [hours = 72] [size = 1920x1080]
import { appendFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { preview } from "vite";

const hours = +(process.argv[2] ?? 72);
const size = process.argv[3] ?? "1920x1080";
const every = Math.min(60_000, (hours * 3.6e6) / 20);
const log = "soak.csv";
const server = await preview({ preview: { port: 0, open: false } });
const browser = await chromium.launch({
  channel: "chrome", headless: process.env.HEADLESS === "1",
  args: ["--enable-unsafe-webgpu", "--ignore-gpu-blocklist", "--kiosk", "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding"],
});
const page = await browser.newPage({ viewport: null });
let loads = 0;
page.on("load", () => loads++);
page.on("console", (m) => m.type() === "error" && console.error(m.text()));
await page.goto(`${server.resolvedUrls.local[0]}installation.html?size=${size}`);
await page.waitForFunction(() => globalThis.installation?.status === "running");
const cdp = await page.context().newCDPSession(page);

const sample = async () => {
  await cdp.send("HeapProfiler.collectGarbage");
  const { usedSize } = await cdp.send("Runtime.getHeapUsage");
  const frames = await page.evaluate(() => new Promise((done) => {
    const ms = [];
    const tick = () => {
      ms.push(globalThis.installation.frameMs);
      if (ms.length < 300) requestAnimationFrame(tick);
      else done(ms.sort((a, b) => a - b));
    };
    tick();
  }));
  return { heapMB: usedSize / 2 ** 20, median: frames[150], p99: frames[297] };
};
const median = (list, key) => list.map((s) => s[key]).sort((a, b) => a - b)[list.length >> 1];

writeFileSync(log, "minutes,heapMB,medianMs,p99Ms,loads\n");
const samples = [];
const start = Date.now();
while (Date.now() - start < hours * 3.6e6) {
  await page.waitForTimeout(every);
  const s = await sample();
  samples.push(s);
  const line = [(Date.now() - start) / 6e4, s.heapMB, s.median, s.p99].map((n) => n.toFixed(2)).join() + `,${loads}`;
  appendFileSync(log, line + "\n");
  console.log(line);
}
await browser.close();
await server.close();

const tenth = Math.max(1, Math.floor(samples.length / 10));
const [a, b] = [samples.slice(0, tenth), samples.slice(-tenth)];
const heap = median(b, "heapMB") - median(a, "heapMB");
const frame = median(b, "median") / median(a, "median");
const ok = heap < 2 && frame < 1.1 && loads === 1;
console.log(`${ok ? "ok  " : "FAIL"} ${hours} h: heap ${heap >= 0 ? "+" : ""}${heap.toFixed(2)} MB, frame time x${frame.toFixed(2)}, ${loads} page load(s)`);
process.exit(ok ? 0 : 1);
