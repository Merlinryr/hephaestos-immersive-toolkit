// Real-Chrome WebGPU verification for M04 (V1, V2, V3, R5).
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { build, preview } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
await build({ root, logLevel: "warn" });
const server = await preview({ root, preview: { port: 0, open: false } });
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-webgpu", "--enable-features=Vulkan", "--ignore-gpu-blocklist", "--use-angle=d3d11"],
});

const trackStatus = async (page) => {
  await page.addInitScript(() => {
    globalThis.__statuses = [];
    document.addEventListener("hephaestos:status", (e) => {
      const { status, tier, level, error } = e.detail;
      globalThis.__statuses.push({ t: performance.now(), status, tier, level, error: error?.kind });
    });
  });
};

try {
  // V1a: no WebGPU, no WebGL2 -> tier C
  {
    const page = await browser.newPage();
    await page.goto(`${base}experiments/production/?nogpu&nogl`);
    await page.waitForFunction(() => document.getElementById("app")?.dataset.status === "fallback", null, { timeout: 10000 });
    const res = await page.evaluate(() => {
      const app = document.getElementById("app");
      return { status: app.dataset.status, tier: app.dataset.tier, text: app.textContent };
    });
    if (res.status !== "fallback" || res.tier !== "C" || !res.text?.includes("tier C")) throw new Error(`V1a failed: ${JSON.stringify(res)}`);
    console.log(`ok   V1a tier C fallback: "${res.text}"`);
    await page.close();
  }

  // V1b: no WebGPU, WebGL2 hook -> tier B
  {
    const page = await browser.newPage({ viewport: { width: 320, height: 240 } });
    await page.goto(`${base}experiments/production/?nogpu`);
    await page.waitForFunction(() => document.getElementById("app")?.dataset.status === "fallback", null, { timeout: 10000 });
    const res = await page.evaluate(() => {
      const app = document.getElementById("app");
      return { status: app.dataset.status, tier: app.dataset.tier, hasCanvas: !!app.querySelector("canvas") };
    });
    if (res.status !== "fallback" || res.tier !== "B" || !res.hasCanvas) throw new Error(`V1b failed: ${JSON.stringify(res)}`);
    console.log("ok   V1b tier B WebGL2 hook active");
    await page.close();
  }

  // V1c: device loss recovery -> retry limit -> tier C / tier B
  for (const [label, query, endTier] of [
    ["V1c-tierC", "lose=350&nogl", "C"],
    ["V1c-tierB", "lose=350", "B"],
  ]) {
    const page = await browser.newPage({ viewport: { width: 320, height: 240 } });
    await trackStatus(page);
    await page.goto(`${base}experiments/production/?${query}`);
    await page.waitForFunction(() => document.getElementById("app")?.dataset.status === "fallback", null, { timeout: 15000 });
    const seq = await page.evaluate(() => globalThis.__statuses.map((s) => `${s.status}:${s.tier}`));
    const lostCount = seq.filter((s) => s.startsWith("lost:")).length;
    if (lostCount !== 2 || seq.at(-1) !== `fallback:${endTier}`) {
      throw new Error(`${label} failed: ${seq.join(" -> ")}`);
    }
    console.log(`ok   ${label} recovery -> fallback: ${seq.join(" -> ")}`);
    await page.close();
  }

  // V2: synthetic GPU load -> step down <= 2 s, step back up after load stops
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await trackStatus(page);
    await page.goto(`${base}experiments/production/?load=12000`);
    await page.waitForFunction(() => document.getElementById("app")?.dataset.status === "running", null, { timeout: 15000 });
    await page.waitForTimeout(300);

    const tDown0 = await page.evaluate(() => performance.now());
    await page.keyboard.press("l");
    try {
      await page.waitForFunction(() => document.getElementById("app")?.dataset.status === "degraded", null, { timeout: 6000 });
    } catch (e) {
      const hud = await page.locator("#hud").textContent();
      const seq = await page.evaluate(() => globalThis.__statuses.map((s) => `${s.status}:${s.tier}:L${s.level}`));
      throw new Error(`V2 timed out waiting for degraded (hud="${hud}", statuses=${seq.join("->")}): ${e.message}`);
    }
    const downInfo = await page.evaluate((t0) => {
      const d = globalThis.__statuses.find((s) => s.status === "degraded" && s.t >= t0);
      return { elapsed: d ? d.t - t0 : performance.now() - t0, level: d?.level ?? -1 };
    }, tDown0);
    if (downInfo.elapsed > 2000) throw new Error(`V2 step-down took ${downInfo.elapsed.toFixed(0)} ms (> 2000 ms)`);

    const tUp0 = await page.evaluate(() => performance.now());
    await page.keyboard.press("l");
    await page.waitForFunction(() => {
      const app = document.getElementById("app");
      return app?.dataset.status === "running";
    }, null, { timeout: 12000 });
    const upInfo = await page.evaluate((t0) => {
      const r = globalThis.__statuses.find((s) => s.status === "running" && s.t > t0);
      return { elapsed: r ? r.t - t0 : performance.now() - t0 };
    }, tUp0);
    console.log(`ok   V2 adaptive quality: down to level ${downInfo.level} in ${downInfo.elapsed.toFixed(0)} ms, back to running in ${upInfo.elapsed.toFixed(0)} ms`);
    await page.close();
  }

  // V3: no debug chunk requested without ?debug
  {
    const page = await browser.newPage({ viewport: { width: 640, height: 480 } });
    const debugReqs = [];
    page.on("request", (r) => { if (/\/debug-[^/]+\.js/.test(r.url())) debugReqs.push(r.url()); });
    await page.goto(`${base}experiments/studio/`);
    await page.waitForFunction(() => document.body.dataset.status === "running", null, { timeout: 15000 });
    await page.waitForTimeout(300);
    if (debugReqs.length) throw new Error(`V3 debug chunk loaded without ?debug: ${debugReqs.join(", ")}`);
    console.log("ok   V3 no debug chunk loaded without ?debug");
    await page.close();
  }

  // R5: ?debug panel mounts, edits settings/steps, exports scene.json
  {
    const page = await browser.newPage({ viewport: { width: 800, height: 600 } });
    const errors = [];
    page.on("console", (m) => m.type() === "error" && !m.text().includes("favicon") && !m.text().startsWith("Failed to load resource") && errors.push(m.text()));
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto(`${base}experiments/production/?debug`);
    await page.waitForFunction(() => document.body.textContent?.includes("export scene.json"), null, { timeout: 15000 });
    await page.waitForTimeout(400);
    const panelText = await page.evaluate(() => {
      const btn = [...document.querySelectorAll("button")].find((b) => b.textContent === "export scene.json");
      return btn?.parentElement?.textContent ?? "";
    });
    if (!/tier A/.test(panelText) || !/status running/.test(panelText) || !/frame /.test(panelText)) {
      throw new Error(`R5 debug stats missing: ${panelText}`);
    }
    const numInput = page.locator("input[type='number']").first();
    await numInput.fill("12");
    await numInput.dispatchEvent("input");
    const stepBox = page.locator("input[type='checkbox']").first();
    await stepBox.uncheck();
    await page.locator("button", { hasText: "export scene.json" }).click();
    if (errors.length) throw new Error(`R5 debug errors: ${errors.join("; ")}`);
    console.log("ok   R5 debug panel live edit + export");
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
