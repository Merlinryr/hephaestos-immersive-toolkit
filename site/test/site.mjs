// Real Chrome checks: both tiers, the quench, the copy button and a page that never scrolls. Needs `vite build` first.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview } from "vite";

const shots = process.argv[2];
const args = ["--enable-unsafe-webgpu", "--ignore-gpu-blocklist", "--use-angle=d3d11"];
const noGpu = `Object.defineProperty(navigator, "gpu", { value: undefined });`;
const server = await preview({ preview: { port: 0, open: false } });
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({ channel: "chrome", args });
const open = async (options, init) => {
  const page = await browser.newPage(options);
  const errors = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(String(e)));
  if (init) await page.addInitScript(init);
  await page.goto(url);
  return { page, errors };
};
const shot = (page, name) => shots && page.screenshot({ path: `${shots}/${name}.png` });

try {
  {
    const { page, errors } = await open({ viewport: { width: 1440, height: 810 }, permissions: ["clipboard-read", "clipboard-write"] });
    await page.waitForFunction(() => document.body.dataset.tier === "A" && ["running", "degraded"].includes(document.body.dataset.status), null, { timeout: 20000 });
    await page.waitForTimeout(2500);
    await shot(page, "forged");
    assert.deepEqual(await page.evaluate(() => {
      const img = document.querySelector("#slot img");
      return [getComputedStyle(img).display, img.currentSrc];
    }), ["none", ""], "the SVG is only for tier C");
    await page.getByRole("button", { name: "Quench it" }).click();
    await page.getByRole("button", { name: "Heat it" }).waitFor();
    await page.waitForTimeout(3000);
    await shot(page, "cold");
    await page.locator("#slot").click();
    await page.getByRole("button", { name: "Quench it" }).waitFor();
    await page.getByRole("button", { name: "Copy" }).click();
    await page.getByRole("button", { name: "Copied" }).waitFor();
    const text = await page.evaluate(() => navigator.clipboard.readText());
    assert.equal(text.replaceAll("\r", ""), "npm create hephaestos my-scene\ncd my-scene\nnpm install\nnpm run dev");
    assert.deepEqual(errors, []);
    console.log("ok   tier A: quench, heat, copy");
    await page.close();
  }
  for (const [width, height] of [[320, 568], [390, 844], [768, 1024], [844, 390], [1024, 640], [1280, 720], [1920, 1080], [2560, 1080]]) {
    const { page, errors } = await open({ viewport: { width, height }, reducedMotion: "reduce" }, noGpu);
    await page.waitForFunction(() => document.body.dataset.tier === "C");
    await page.evaluate(() => document.fonts.ready);
    await page.waitForFunction(() => document.querySelector("#slot img").naturalWidth > 0);
    await shot(page, `${width}x${height}`);
    const { scroll, clipped, ring } = await page.evaluate(() => {
      const copy = document.querySelector(".copy");
      return {
        scroll: [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight],
        clipped: [copy, document.querySelector("pre")].map((e) => [e.scrollWidth - e.clientWidth, e.scrollHeight - e.clientHeight]),
        ring: document.querySelector("#slot img").getBoundingClientRect().height,
      };
    });
    assert.ok(Math.max(...scroll) <= 0, `${width}x${height} page scrolls: ${scroll}`);
    assert.ok(Math.max(...clipped.flat()) <= 0, `${width}x${height} text is cut: ${clipped}`);
    assert.ok(ring >= 120, `${width}x${height} ring is ${ring} px`);
    assert.deepEqual(errors, []);
    await page.close();
  }
  console.log("ok   tier C: the SVG logo, no scroll from 320x568 to 2560x1080");
} finally {
  await browser.close();
  await server.close();
}
