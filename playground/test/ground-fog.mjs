// The player stays between the walls and out of the columns. A walk and a jump push the fog, and the fog comes back.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { createServer } from "vite";

const out = process.env.OUT;
if (out) mkdirSync(out, { recursive: true });
const server = await createServer({ root: fileURLToPath(new URL("..", import.meta.url)), logLevel: "warn", server: { port: 0, open: false } });
await server.listen();
const browser = await chromium.launch({ channel: "chrome", args: ["--enable-unsafe-webgpu", "--ignore-gpu-blocklist", "--use-angle=d3d11"] });

try {
  const errors = [];
  const open = async (query, viewport) => {
    const page = await browser.newPage({ viewport });
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    page.on("pageerror", (e) => errors.push(String(e)));
    await page.goto(`${server.resolvedUrls.local[0]}experiments/ground-fog/?${query}`);
    await page.waitForFunction(() => document.body.dataset.status === "running", null, { timeout: 30000 });
    return page;
  };
  // ?capture: each frame is 1/60 s
  const run = (page, seconds) => page.evaluate(async (n) => { for (let i = 0; i < n; i++) await globalThis.capture.frame(); }, Math.round(seconds * 60));
  const press = async (page, keys, seconds) => {
    for (const key of keys) await page.keyboard.down(key);
    await run(page, seconds);
    for (const key of keys) await page.keyboard.up(key);
  };
  // Share of pixels that differ by more than 8 / 255 on a channel
  const difference = (page, a, b) => page.evaluate(async (images) => {
    const [x, y] = await Promise.all(images.map(async (data) => {
      const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
      const context = new OffscreenCanvas(image.width, image.height).getContext("2d");
      context.drawImage(image, 0, 0);
      return context.getImageData(0, 0, image.width, image.height).data;
    }));
    let count = 0;
    for (let i = 0; i < x.length; i += 4) if ([0, 1, 2].some((c) => Math.abs(x[i + c] - y[i + c]) > 8)) count++;
    return count / (x.length / 4);
  }, [a, b].map((image) => image.toString("base64")));

  const page = await open("capture", { width: 640, height: 360 });
  const escapes = await page.evaluate(async () => {
    const { arena, columns, createPlayer, movePlayer, pill } = await import("/experiments/ground-fog/world.ts");
    let escapes = 0, top = 0;
    for (let i = 0; i < 64; i++) {
      const player = createPlayer(), angle = i / 64 * Math.PI * 2;
      for (let t = 0; t < 400; t++) {
        // 0.1 s is the longest frame of the kit
        movePlayer(player, { x: Math.sin(angle), z: Math.cos(angle), run: true, jump: t % 40 === 0 }, t % 2 ? 0.1 : 1 / 60);
        const [x, y, z] = player.position;
        top = Math.max(top, y);
        const outside = Math.max(Math.abs(x), Math.abs(z)) > arena / 2 - pill.radius + 1e-6;
        const buried = columns.some((c) => Math.hypot(x - c.center[0], z - c.center[2]) < c.half[0] + pill.radius - 1e-6);
        if (outside || buried || y < 0) escapes++;
      }
    }
    return { escapes, top };
  });
  assert.equal(escapes.escapes, 0, "The player went through a solid");
  assert(escapes.top > 0.8, `The jump is ${escapes.top} m high`);

  // Without noise the fog at rest is a constant picture.
  await page.evaluate(async () => { Object.assign((await import("/experiments/ground-fog/settings.ts")).look, { view: 1, relief: 0, refill: 0.5, lamps: 0, lampSpeed: 0 }); });
  const shot = (name) => page.locator("canvas").screenshot({ path: out && `${out}/${name}.png`, style: "#keys{display:none}" });
  await run(page, 1);
  const rest = await shot("rest");
  await press(page, ["Space"], 0.1);
  await run(page, 1.4);
  const crater = await difference(page, rest, await shot("crater"));
  await run(page, 15);
  const healed = await difference(page, rest, await shot("healed"));
  await press(page, ["KeyD"], 1);
  await press(page, ["KeyA"], 1);
  await run(page, 0.5);
  const trail = await difference(page, rest, await shot("trail"));
  console.log({ crater, healed, trail });
  assert(crater > 0.005, "A jump does not move the fog");
  assert(trail > 0.01, "A walk does not move the fog");
  assert(healed < 0.002, "The fog does not come back");
  assert.deepEqual(errors, []);
  console.log("ok   the player pushes the fog, the fog comes back");

  if (out) {
    const large = await open("capture", { width: 1600, height: 900 });
    const picture = (name) => large.locator("canvas").screenshot({ path: `${out}/${name}.png`, style: "#keys{display:none}" });
    await run(large, 2);
    await picture("0-idle");
    await press(large, ["KeyW"], 1.6);
    await picture("1-walk");
    await press(large, ["ShiftLeft", "KeyW", "KeyA"], 0.8);
    await picture("2-run");
    await press(large, ["Space"], 0.1);
    await run(large, 0.25);
    await picture("3-air");
    await run(large, 0.55);
    await picture("4-land");
    for (const view of [1, 2, 3]) {
      await large.evaluate(async (view) => { (await import("/experiments/ground-fog/settings.ts")).look.view = view; }, view);
      await run(large, 0.02);
      await picture(`5-view-${view}`);
    }
    const live = await open("debug", { width: 1920, height: 1080 });
    await live.waitForTimeout(3000);
    await live.screenshot({ path: `${out}/6-panel.png` });
    console.log(await live.evaluate(() => globalThis.handle?.passTimings));
    assert.deepEqual(errors, []);
  }
} finally {
  await browser.close();
  await server.close();
}
