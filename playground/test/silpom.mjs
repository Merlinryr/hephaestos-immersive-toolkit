// SilPOM must match a brute-force march of the same relief, and must cut the outline that regular POM leaves smooth.
// Every setting must have a panel control and change the frame.
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { createServer } from "vite";

const out = process.env.OUT;
if (out) mkdirSync(out, { recursive: true });
const server = await createServer({ root: fileURLToPath(new URL("..", import.meta.url)), logLevel: "warn", server: { port: 0, open: false } });
await server.listen();
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-webgpu", "--ignore-gpu-blocklist", "--use-angle=d3d11"],
});

try {
  const errors = [];
  const open = async (query, viewport) => {
    const page = await browser.newPage({ viewport });
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto(`${server.resolvedUrls.local[0]}experiments/silpom/?${query}`);
    return page;
  };
  const shot = async (page, body, split) => {
    await page.evaluate(([body, split]) => {
      document.getElementById("stage").dataset.samples = "0";
      document.querySelector(`[value=${body}]`).click();
      const slider = document.getElementById("split");
      slider.value = split;
      slider.dispatchEvent(new Event("input"));
    }, [body, split]);
    await page.waitForFunction(() => document.getElementById("stage").dataset.samples === "64", null, { timeout: 120000 });
    return page.locator("#stage canvas").screenshot({ style: ".divider,#split,fieldset,[data-hephaestos-debug]{display:none!important}" });
  };
  // Share of pixels that differ by more than 24 / 255 on a channel
  const difference = (page, a, b) => page.evaluate(async (images) => {
    const [x, y] = await Promise.all(images.map(async (data) => {
      const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
      const context = new OffscreenCanvas(image.width, image.height).getContext("2d");
      context.drawImage(image, 0, 0);
      return context.getImageData(0, 0, image.width, image.height).data;
    }));
    let count = 0;
    for (let i = 0; i < x.length; i += 4) if ([0, 1, 2].some((c) => Math.abs(x[i + c] - y[i + c]) > 24)) count++;
    return count / (x.length / 4);
  }, [a, b].map((image) => image.toString("base64")));

  const small = { width: 480, height: 270 };
  const page = await open("", small);
  const truth = await open("reference", small);
  for (const body of ["sphere", "cube", "wall"]) {
    const silpom = await shot(page, body, 0);
    const pom = await shot(page, body, 1);
    const exact = await shot(truth, body, 0);
    const error = await difference(page, silpom, exact), gap = await difference(page, pom, exact);
    console.log(`${body}: SilPOM ${(error * 100).toFixed(3)} %, POM ${(gap * 100).toFixed(1)} % of pixels differ from the brute-force march`);
    if (out) for (const [name, image] of Object.entries({ silpom, pom, exact })) writeFileSync(`${out}/${body}-${name}.png`, image);
    assert(error < 0.001, `${body}: SilPOM differs from the reference`);
    assert(gap > 0.02, `${body}: POM and SilPOM look the same`);
  }

  // The handle and the divider follow the pointer.
  await page.mouse.move(470, 135);
  await page.mouse.down();
  await page.mouse.move(120, 135, { steps: 5 });
  await page.mouse.up();
  const split = await page.locator("#split").evaluate((e) => e.valueAsNumber);
  assert(Math.abs(split - 0.25) < 0.02, `The slider is at ${split}`);
  assert.deepEqual(errors, []);
  console.log("ok   SilPOM matches the brute-force march, slider works");

  const panel = await open("debug", small);
  await panel.waitForSelector("[data-hephaestos-debug]", { state: "attached" });
  const source = await (await panel.request.get(`${server.resolvedUrls.local[0]}experiments/silpom/debug.ts`)).text();
  const values = { view: 5, maxSteps: 12, moss: 0.4 };
  const set = async (key) => {
    const keys = await panel.evaluate(async ({ key, values }) => {
      const { look, material } = await import("/experiments/silpom/settings.ts");
      globalThis.defaults ??= structuredClone({ ...look, ...material });
      const nudge = (v) => v * 1.4 + 0.02;
      for (const group of [look, material]) for (const k in group) {
        const rest = globalThis.defaults[k];
        group[k] = k !== key ? structuredClone(rest) : values[k] ?? (Array.isArray(rest) ? rest.map(nudge) : nudge(rest));
      }
      return Object.keys(globalThis.defaults);
    }, { key, values });
    return { keys, image: await shot(panel, "cube", 0.5) };
  };
  const { keys, image: rest } = await set();
  for (const key of keys) {
    assert.match(source, new RegExp(`\\b${key}:`), `${key} has no control`);
    assert(!rest.equals((await set(key)).image), `${key} does not change the frame`);
  }
  assert(rest.equals((await set()).image), "Defaults do not restore the frame");
  assert.deepEqual(errors, []);
  console.log(`ok   ${keys.length} settings are wired`);

  if (out) {
    const large = await open("debug", { width: 1920, height: 1080 });
    for (const body of ["sphere", "cube", "wall"]) {
      writeFileSync(`${out}/${body}.png`, await shot(large, body, 0.5));
    }
    await large.screenshot({ path: `${out}/page.png` });
    await large.locator(".hph-pill").click();
    for (const view of [1, 2, 3, 4, 5, 0]) {
      await large.evaluate(async (view) => { (await import("/experiments/silpom/settings.ts")).look.view = view; }, view);
      await shot(large, "sphere", 0.5);
      await large.screenshot({ path: `${out}/view-${view}.png` });
    }
  }
} finally {
  await browser.close();
  await server.close();
}
