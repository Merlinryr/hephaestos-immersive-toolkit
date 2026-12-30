import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import worker, { HOSTS, LAB_URL } from "./worker.ts";

function readJsonc(relativePath: string) {
  return JSON.parse(readFileSync(new URL(relativePath, import.meta.url), "utf8"));
}

function mockAssets() {
  const fetched: string[] = [];
  const env = {
    ASSETS: {
      async fetch(input: Request | string | URL) {
        const req = input instanceof Request ? input : new Request(input);
        fetched.push(new URL(req.url).pathname);
        return new Response(req.method === "HEAD" ? null : `<html>${new URL(req.url).pathname}</html>`, {
          status: 200,
          headers: { "Content-Type": "text/html; charset=utf-8" },
        });
      },
    },
  };
  return { env, fetched };
}

test("playground wrangler.jsonc matches HOSTS and hardens static routing", () => {
  const config = readJsonc("./wrangler.jsonc");
  assert.equal("account_id" in config, false);
  assert.equal(config.workers_dev, false);
  assert.equal(config.assets.html_handling, "none");
  assert.equal(config.assets.not_found_handling, "none");
  assert.deepEqual(
    config.routes.map((route: { pattern: string }) => route.pattern),
    Object.keys(HOSTS),
  );
  assert.ok(config.routes.every((route: { custom_domain: boolean }) => route.custom_domain === true));
});

test("every routed experiment exists and is listed in vite.config.ts", () => {
  const viteConfig = readFileSync(new URL("./vite.config.ts", import.meta.url), "utf8");
  for (const slug of Object.values(HOSTS)) {
    assert.ok(existsSync(new URL(`./experiments/${slug}/index.html`, import.meta.url)), `missing ${slug}/index.html`);
    assert.ok(viteConfig.includes(`"${slug}"`), `missing "${slug}" in vite.config.ts`);
  }
});

test("site wrangler.jsonc is assets-only and routes hephaestos.merlinroyer.com", () => {
  const config = readJsonc("../site/wrangler.jsonc");
  assert.equal("account_id" in config, false);
  assert.equal("main" in config, false);
  assert.equal(config.workers_dev, false);
  assert.equal(config.assets.directory, "./dist");
  assert.deepEqual(config.routes, [{ pattern: "hephaestos.merlinroyer.com", custom_domain: true }]);
});

test("production hosts serve their mapped experiment with cache and security headers", async () => {
  for (const [host, slug] of Object.entries(HOSTS)) {
    const { env, fetched } = mockAssets();
    const res = await worker.fetch(new Request(`https://${host}/`), env);
    assert.equal(res.status, 200);
    assert.deepEqual(fetched, [`/experiments/${slug}/index.html`]);
    assert.equal(res.headers.get("Cache-Control"), "public, max-age=0, must-revalidate");
    assert.equal(res.headers.get("X-Content-Type-Options"), "nosniff");
    assert.equal(res.headers.get("Referrer-Policy"), "strict-origin-when-cross-origin");
  }
});

test("query strings are accepted on root requests", async () => {
  const { env, fetched } = mockAssets();
  const res = await worker.fetch(new Request("https://veil.merlinroyer.com/?debug"), env);
  assert.equal(res.status, 200);
  assert.deepEqual(fetched, ["/experiments/veil/index.html"]);
});

test(".localhost hosts resolve locally and unknown .localhost redirects to LAB_URL", async () => {
  const veil = mockAssets();
  const veilRes = await worker.fetch(new Request("http://veil.localhost:8787/"), veil.env);
  assert.equal(veilRes.status, 200);
  assert.deepEqual(veil.fetched, ["/experiments/veil/index.html"]);

  const silpom = mockAssets();
  const silpomRes = await worker.fetch(new Request("http://silpom.localhost:8787/"), silpom.env);
  assert.equal(silpomRes.status, 200);
  assert.deepEqual(silpom.fetched, ["/experiments/silpom/index.html"]);

  const styles = mockAssets();
  const stylesRes = await worker.fetch(new Request("http://styles.localhost:8787/"), styles.env);
  assert.equal(stylesRes.status, 302);
  assert.equal(stylesRes.headers.get("Location"), LAB_URL);
  assert.deepEqual(styles.fetched, []);
});

test("/index.html redirects 308 to / preserving query string", async () => {
  const { env, fetched } = mockAssets();
  const res = await worker.fetch(new Request("https://silpom.merlinroyer.com/index.html?debug"), env);
  assert.equal(res.status, 308);
  assert.equal(res.headers.get("Location"), "https://silpom.merlinroyer.com/?debug");
  assert.deepEqual(fetched, []);
});

test("HEAD is allowed and POST returns 405 with Allow header", async () => {
  const head = mockAssets();
  const headRes = await worker.fetch(new Request("https://veil.merlinroyer.com/", { method: "HEAD" }), head.env);
  assert.equal(headRes.status, 200);
  assert.deepEqual(head.fetched, ["/experiments/veil/index.html"]);

  const post = mockAssets();
  const postRes = await worker.fetch(new Request("https://veil.merlinroyer.com/", { method: "POST" }), post.env);
  assert.equal(postRes.status, 405);
  assert.equal(postRes.headers.get("Allow"), "GET, HEAD");
  assert.deepEqual(post.fetched, []);
});

test("non-root paths return 404 and unknown production hosts redirect to LAB_URL", async () => {
  for (const path of ["/experiments/silpom/index.html", "/capture.mp4", "/anything"]) {
    const { env, fetched } = mockAssets();
    const res = await worker.fetch(new Request(`https://veil.merlinroyer.com${path}`), env);
    assert.equal(res.status, 404);
    assert.deepEqual(fetched, []);
  }

  for (const host of ["styles.merlinroyer.com", "unknown.merlinroyer.com"]) {
    const { env, fetched } = mockAssets();
    const res = await worker.fetch(new Request(`https://${host}/`), env);
    assert.equal(res.status, 302);
    assert.equal(res.headers.get("Location"), LAB_URL);
    assert.deepEqual(fetched, []);
  }
});
