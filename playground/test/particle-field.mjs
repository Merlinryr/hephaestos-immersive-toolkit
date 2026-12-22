import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { preview } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const bench = process.argv.includes("--bench");
const server = await preview({ root, preview: { port: 0, open: false } });
const browser = await chromium.launch({ channel: "chrome" });
const base = server.resolvedUrls.local[0] + "experiments/particle-field/?debug";
const uhd = { width: 3840, height: 2160 };
const errors = [];

async function verify(page) {
  const frame = async (count) => {
    await page.evaluate(async (n) => {
      for (let i = 0; i < n; i++) await globalThis.capture.frame();
    }, count);
    return page.locator("#stage canvas").screenshot({ style: "[data-hephaestos-debug]{display:none}" });
  };
  const open = async () => {
    await page.goto(base + "&capture");
    await page.waitForFunction(() => globalThis.capture);
  };
  await open();
  const free = await frame(30);
  await open();
  await page.mouse.move(480, 300);
  await page.mouse.down();
  const stirred = await frame(30);
  await page.mouse.up();
  assert.notDeepEqual(stirred, free, "Cursor did not displace the field");
  const globe = async (hover) => {
    await page.goto(base + "&capture&mode=earth");
    await page.waitForFunction(() => globalThis.capture);
    await frame(10);
    if (hover) for (let x = 300; x <= 660; x += 40) await page.mouse.move(x, 300), await frame(2);
    else await frame(20);
    return frame(5);
  };
  assert.deepEqual(await globe(true), await globe(false), "Cursor distorted the globe");
  await open();
  await page.keyboard.press("Space");
  const mid = await frame(86);
  const earth = await frame(100);
  await page.keyboard.press("Space");
  const returned = await frame(186);

  const region = (png) => page.evaluate(async (src) => {
    const img = await createImageBitmap(await (await fetch("data:image/png;base64," + src)).blob());
    const ctx = new OffscreenCanvas(img.width, img.height).getContext("2d");
    ctx.drawImage(img, 0, 0);
    const { data } = ctx.getImageData(0, 0, img.width, img.height);
    let center = 0, edge = 0, sahara = 0, atlantic = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (Math.max(data[i], data[i + 1], data[i + 2]) < 92) continue;
      const x = ((i / 4) % img.width - img.width / 2) / img.height;
      const y = Math.floor(i / 4 / img.width) / img.height;
      if (Math.abs(x) > 0.48) edge++;
      else center++;
      if (Math.abs(x + 0.11) < 0.05 && Math.abs(y - 0.47) < 0.05) sahara++;
      if (Math.abs(x + 0.21) < 0.04 && Math.abs(y - 0.7) < 0.04) atlantic++;
    }
    return { center, edge, sahara, atlantic };
  }, png.toString("base64"));
  for (const png of [free, mid, returned]) {
    const { center, edge } = await region(png);
    assert.ok(center > 1000 && edge > 50, "Expected a luminous field extending past the globe");
  }
  const { center, edge, sahara, atlantic } = await region(earth);
  assert.ok(center > 1000 && edge === 0, "Earth must gather into the center");
  assert.ok(sahara > 100 && atlantic === 0, "Expected particles over the Sahara and a clear Atlantic");

  await page.goto(base);
  await page.waitForFunction(() => globalThis.particleStats?.frames > 4);
  const rotation = () => page.evaluate(() => globalThis.particleStats.rotation);
  await page.keyboard.press("Space");
  await page.waitForTimeout(3200);
  await page.mouse.move(400, 400);
  await page.mouse.down();
  for (let x = 400; x <= 880; x += 40) await page.mouse.move(x, 400 - (x - 400) / 3), await page.waitForTimeout(16);
  await page.mouse.up();
  const released = (await rotation())[0];
  await page.waitForTimeout(250);
  const after = await rotation();
  assert.ok(released - after[0] > 0.05 && Math.abs(after[1] - 0.32) > 0.05, "Globe rotation has no inertia after release");
  await page.keyboard.press("Space");
  await page.waitForTimeout(100);
  const leaving = (await rotation())[0];
  await page.waitForTimeout(500);
  assert.ok(Math.abs((await rotation())[0] - leaving) > 0.02, "Globe stopped rotating while returning to free");
  await page.keyboard.press("Space");
  await page.waitForTimeout(50);
  assert.ok(Math.abs((await rotation())[1] - 0.32) < 1e-6, "Globe rotation was not reset");
  await page.keyboard.press("Space");
  await page.keyboard.press("KeyP");
  const canvasShot = () => page.locator("#stage canvas").screenshot({ style: "[data-hephaestos-debug]{display:none}" });
  const copper = await canvasShot();
  await page.click('[aria-label="Open debug panel"]');
  await page.getByRole("radio", { name: "silver" }).click();
  await page.waitForTimeout(100);
  assert.notDeepEqual(await canvasShot(), copper, "Silver look did not change the paused frame");
  assert.equal(await page.locator("#controls nav button").count(), 3, "Bottom bar must hold only the mode toggle and fullscreen");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save 4K" }).click();
  const png = await readFile(await (await download).path());
  assert.equal(png.readUInt32BE(16), uhd.width);
  assert.equal(png.readUInt32BE(20), uhd.height);
  assert.ok((await region(png)).center > 10000, "Empty 4K export");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator("#earth").dispatchEvent("click"); // debug pill overlaps the bar on phones
  await page.waitForFunction(() => document.querySelector("#stage canvas").width === 390);
  assert.equal(await page.locator("#earth").getAttribute("aria-pressed"), "true");
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
  console.log("Particle field, 3D interaction, round trip, controls and 4K export passed");
}

async function benchmark(page) {
  await page.goto(base);
  await page.waitForFunction(() => globalThis.particleStats?.frames > 60);
  assert.deepEqual(await page.locator("#stage canvas").evaluate(({ width, height }) => ({ width, height })), uhd);
  const report = [];
  for (const stage of ["free", "stir", "morph", "earth", "return"]) {
    if (stage === "morph" || stage === "return") await page.keyboard.press("Space");
    report.push(await page.evaluate(async (stage) => {
      const canvas = document.querySelector("canvas");
      const stats = globalThis.particleStats;
      const start = performance.now(), initial = stats.frames;
      const times = [], gpu = [], intervals = [];
      let prev = initial, head = 0, minimum = Infinity;
      while (performance.now() - start < 3200) {
        await new Promise(requestAnimationFrame);
        const t = performance.now() - start;
        if (stage === "stir") {
          canvas.dispatchEvent(new PointerEvent("pointermove", {
            clientX: innerWidth * (0.5 + 0.24 * Math.cos(t * 0.004)),
            clientY: innerHeight * (0.5 + 0.18 * Math.sin(t * 0.004)),
          }));
        }
        if (stats.frames !== prev) {
          prev = stats.frames;
          if (times.length) intervals.push(t - times.at(-1));
          times.push(t);
          gpu.push(Object.values(stats.timings).reduce((a, b) => a + b, 0));
        }
        while (times[head] <= t - 1000) head++;
        if (t >= 1000) minimum = Math.min(minimum, times.length - head);
      }
      const p95 = (a) => a.sort((x, y) => x - y)[Math.floor(0.95 * a.length)]?.toFixed(2);
      const fps = (stats.frames - initial) * 1000 / (performance.now() - start);
      return { stage, fps: fps.toFixed(1), min1s: minimum, frameP95ms: p95(intervals), gpuP95ms: p95(gpu) };
    }, stage));
  }
  console.table(report);
  assert.ok(report.every((r) => r.min1s >= 80), "Below 80 fps in a one-second window");
}

try {
  const page = await browser.newPage({ viewport: bench ? uhd : { width: 960, height: 600 }, reducedMotion: "no-preference" });
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(e.message));
  await (bench ? benchmark(page) : verify(page));
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server.close();
}
