// Every veil setting must have a panel control and change the frame. Speeds and the fluid are inert while paused.
// The pointer must distort the veil and leave the scene behind it alone.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { createServer } from "vite";

const inert = ["wind", "mutation", "distortion", "fluidRadius", "fluidCurl", "fluidFade"];
// Some settings only show in a scene that reaches them.
const bases = {
  // The sun is behind the veil: only steep folds reflect it.
  rim: { reliefBroad: 5, reliefMedium: 5, reliefFine: 5 },
  // The default medium bends light less than the limit.
  maxRefraction: { medium: 1.33 },
  // Only sharp areas show dispersion.
  dispersion: { aperture: 16, focus: 33.5 },
};
const server = await createServer({ root: fileURLToPath(new URL("..", import.meta.url)), logLevel: "warn", server: { port: 0, open: false } });
await server.listen();
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-webgpu", "--ignore-gpu-blocklist", "--use-angle=d3d11"],
});

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, reducedMotion: "reduce" });
  const errors = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`${server.resolvedUrls.local[0]}experiments/veil/?debug`);
  await page.waitForFunction(() => globalThis.veilStats?.frames && document.querySelector("[data-hephaestos-debug]"), null, { timeout: 60000 });
  const source = await (await page.request.get(`${server.resolvedUrls.local[0]}experiments/veil/debug.ts`)).text();

  const frame = async (key, base = {}) => {
    await page.evaluate(async ({ key, base }) => {
      const { settings, state } = await import("/experiments/veil/controls.ts");
      globalThis.defaults ??= structuredClone(settings);
      Object.assign(settings, structuredClone(globalThis.defaults), base);
      const nudge = (v) => v * 1.3 + 0.1;
      if (key) settings[key] = Array.isArray(settings[key]) ? settings[key].map(nudge) : nudge(settings[key]);
      const { frames } = globalThis.veilStats;
      state.revision++;
      while (globalThis.veilStats.frames === frames) await new Promise(requestAnimationFrame);
    }, { key, base });
    return page.locator("#stage canvas").screenshot({ style: "[data-hephaestos-debug]{display:none}" });
  };
  const rest = await frame();
  const keys = await page.evaluate(() => Object.keys(globalThis.defaults));
  for (const key of keys) {
    assert.match(source, new RegExp(`\\b${key}:`), `${key} has no control`);
    if (inert.includes(key)) continue;
    const base = bases[key];
    const before = base ? await frame(undefined, base) : rest;
    assert(!before.equals(await frame(key, base)), `${key} does not change the frame`);
  }
  assert(rest.equals(await frame()), "Defaults do not restore the frame");
  const play = (playback) => page.evaluate(async (playback) => {
    (await import("/experiments/veil/controls.ts")).state.playback = playback;
  }, playback);
  await play("playing");
  await page.mouse.move(400, 250);
  await page.mouse.move(850, 330, { steps: 30 });
  await play("paused");
  const flat = { distortion: 0 };
  assert(!(await frame()).equals(await frame(undefined, flat)), "The pointer does not distort the veil");
  assert((await frame(undefined, { strength: 0 })).equals(await frame(undefined, { ...flat, strength: 0 })), "The fluid moves the scene behind the veil");
  if (process.env.OUT) {
    writeFileSync(`${process.env.OUT}/fluid.png`, await frame());
    writeFileSync(`${process.env.OUT}/flat.png`, await frame(undefined, flat));
  }
  await frame(undefined, { thickness: 500 });
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export JSON", includeHidden: true }).dispatchEvent("click"),
  ]);
  const config = JSON.parse(readFileSync(await file.path(), "utf8"));
  assert.equal(file.suggestedFilename(), "the-veil.json");
  assert.deepEqual(config, await page.evaluate(() => ({ ...globalThis.defaults, thickness: 500 })));
  assert.deepEqual(errors, []);
  console.log(`ok   ${keys.length} veil settings are wired`);
  if (process.env.OUT) {
    await page.screenshot({ path: `${process.env.OUT}/panel.png` });
    await page.locator("[data-hephaestos-debug] button").first().click();
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${process.env.OUT}/panel-open.png` });
  }
} finally {
  await browser.close();
  await server.close();
}
