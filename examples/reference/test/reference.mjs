// Real Chrome checks for the site tiers (R1) and the installation build (R2, R3). Needs `vite build` first.
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview } from "vite";

const args = ["--enable-unsafe-webgpu", "--ignore-gpu-blocklist", "--use-angle=d3d11"];
const noGpu = `Object.defineProperty(navigator, "gpu", { value: undefined });`;
const noGl = `const get = HTMLCanvasElement.prototype.getContext;
HTMLCanvasElement.prototype.getContext = function (k, ...a) { return k === "webgl2" ? null : get.call(this, k, ...a); };`;
const server = await preview({ preview: { port: 0, open: false } });
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({ channel: "chrome", args });

const open = async (path, { init = "", expected = [], ...context } = {}) => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, ...context });
  const errors = [];
  page.on("console", (m) => m.type() === "error" && !expected.some((e) => m.text().includes(e)) && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(String(e)));
  if (init) await page.addInitScript(init);
  return { page, errors, go: () => page.goto(url + path) };
};
const readout = (page) => page.locator("#readout").evaluate((e) => [...e.children].map((c) => c.textContent).join(" "));
const until = (page, fn, arg, timeout = 20000) => page.waitForFunction(fn, arg, { timeout, polling: 50 });

try {
  for (const [tier, init, expected] of [["A", ""], ["B", noGpu], ["C", noGpu + noGl, ["WebGL2 tier failed"]]]) {
    const { page, errors, go } = await open("", { init, expected });
    await go();
    await until(page, (t) => document.body.dataset.tier === t && ["running", "degraded", "fallback"].includes(document.body.dataset.status), tier);
    await until(page, () => document.querySelector("#readout").textContent.includes("20 °C"));
    await page.evaluate(() => document.querySelector(".twist").scrollIntoView({ behavior: "instant" }));
    await until(page, () => /1,\d+ °C/.test(document.querySelector("#readout").textContent) && document.documentElement.dataset.light === "night");
    await page.evaluate(() => scrollTo({ top: 1e6, behavior: "instant" }));
    await until(page, () => document.querySelector("#readout").textContent === "300 °CBlue");
    if (tier === "C") await until(page, () => document.querySelector("video").currentTime > 7);
    else {
      await page.getByRole("radio", { name: "Straw" }).check();
      await until(page, () => document.querySelector("#readout").textContent === "220 °CStraw");
    }
    assert.deepEqual(errors, []);
    console.log(`ok   site tier ${tier}: ${await readout(page)}`);
    await page.close();
  }

  for (const width of [320, 390, 768, 1024]) {
    const { page, go } = await open("", { viewport: { width, height: 700 }, reducedMotion: "reduce" });
    await go();
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(wide <= 0, `${width} px overflows by ${wide}`);
    const clash = await page.evaluate(() => {
      const r = document.querySelector("#readout").getBoundingClientRect();
      return [...document.querySelectorAll(".pin")].filter((pin) => {
        pin.parentElement.scrollIntoView({ behavior: "instant" });
        const slot = pin.querySelector(".slot").getBoundingClientRect();
        return slot.height < 80 || [...pin.querySelectorAll("h1, h2, p, a, label")].some((e) => {
          const b = e.getBoundingClientRect();
          return b.right > r.left && b.bottom > r.top && b.top < r.bottom;
        });
      }).map((pin) => pin.parentElement.className);
    });
    assert.deepEqual(clash, [], `text meets the readout at ${width} px`);
    await page.close();
  }
  console.log("ok   site layout: 320, 390, 768 and 1024 px");

  {
    const { page, errors, go } = await open("installation.html?size=2560x1440&idle=2&ws=ws://sensor/", { expected: ["device-lost"] });
    let sensor;
    let losses = 0;
    page.on("console", (m) => (losses += +m.text().includes("device-lost")));
    await page.routeWebSocket("ws://sensor/", (ws) => (sensor = ws));
    await go();
    await until(page, () => globalThis.installation?.status === "running");
    const state = () => page.evaluate(() => {
      const { canvas, quality, status, time } = globalThis.installation;
      return { size: [canvas.width, canvas.height], adaptive: !!quality, status, time, presence: document.documentElement.dataset.presence, label: document.querySelector("#label").textContent };
    });
    const first = await state();
    assert.deepEqual([first.size, first.adaptive, first.presence], [[2560, 1440], false, "attract"]);
    await until(page, (label) => document.querySelector("#label").textContent !== label, first.label);
    console.log("ok   installation: fixed 2560x1440, no adaptive steps, attract loop moves");

    for (const bad of ["{", "null", '{"x":"1","y":0}']) sensor.send(bad);
    assert.equal((await state()).presence, "attract");
    const beat = setInterval(() => sensor.send(JSON.stringify({ x: 1, y: 0 })), 200);
    await until(page, () => document.documentElement.dataset.presence === "active" && document.querySelector("#label").textContent === "300 °CBlue");
    clearInterval(beat);
    await until(page, () => document.documentElement.dataset.presence === "attract");
    console.log("ok   installation: sensor drives the steel, idle returns to attract");

    await (await browser.newBrowserCDPSession()).send("Browser.crashGpuProcess").catch(() => {});
    for (let i = 0; i < 100 && !losses; i++) await page.waitForTimeout(100);
    assert.ok(losses, "the GPU crash did not reach the page");
    await until(page, () => globalThis.installation?.status === "running" && globalThis.installation.tier === "A", undefined, 60000);
    const t = (await state()).time;
    await until(page, (t) => globalThis.installation.time > t, t);
    console.log("ok   installation: recovers from a GPU process crash");

    await page.evaluate(() => { globalThis.stuck = true; globalThis.requestAnimationFrame = () => 0; });
    await until(page, () => !globalThis.stuck && globalThis.installation?.status === "running", undefined, 60000);
    console.log("ok   installation: watchdog reloads a frozen page");
    assert.deepEqual(errors, []);
  }
} finally {
  await browser.close();
  await server.close();
}
