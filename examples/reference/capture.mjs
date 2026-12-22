import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { preview } from "vite";

const settings = JSON.parse(readFileSync("scene.json", "utf8")).settings;
const frames = +(process.argv[2] ?? settings.loopFrames);
const size = +(process.argv[3] ?? 960);
const out = process.env.OUT ?? "public";
mkdirSync(out, { recursive: true });

const server = await preview({ preview: { port: 0, open: false } });
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-webgpu", "--enable-features=Vulkan", "--ignore-gpu-blocklist", "--use-angle=d3d11"],
});
const ffmpeg = spawn(
  "ffmpeg",
  ["-y", "-v", "error", "-f", "image2pipe", "-c:v", "png", "-framerate", "60", "-i", "-", "-c:v", "libx264", "-crf", "24", "-g", "6", "-movflags", "+faststart", "-pix_fmt", "yuv420p", `${out}/capture.mp4`],
  { stdio: ["pipe", "inherit", "inherit"] },
);
const done = new Promise((resolve, reject) => ffmpeg.on("exit", (c) => (c ? reject(new Error(`ffmpeg ${c}`)) : resolve())));

try {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  page.on("console", (m) => m.type() === "error" && console.error(m.text()));
  await page.goto(`${server.resolvedUrls.local[0]}?capture`);
  await page.waitForFunction(() => globalThis.capture, null, { timeout: 30000 });
  const canvas = page.locator("canvas");
  for (let i = 0; i < frames; i++) {
    await page.evaluate(() => globalThis.capture.frame());
    const png = await canvas.screenshot();
    if (i === 0) writeFileSync(`${out}/poster.png`, png);
    if (!ffmpeg.stdin.write(png)) await new Promise((r) => ffmpeg.stdin.once("drain", r));
  }
} finally {
  ffmpeg.stdin.end();
  await done;
  await browser.close();
  await server.close();
}
