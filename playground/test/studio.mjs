// Real-Chrome WebGPU verification for the studio debug panel (M04 V3, R5).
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

try {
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
    await page.goto(`${base}experiments/studio/?debug`);
    await page.waitForFunction(() => document.body.textContent?.includes("export scene.json"), null, { timeout: 15000 });
    await page.waitForTimeout(400);
    const panelText = await page.evaluate(() => {
      const btn = [...document.querySelectorAll("button")].find((b) => b.textContent === "export scene.json");
      return btn?.closest("[data-hephaestos-debug]")?.textContent ?? btn?.parentElement?.textContent ?? "";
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
