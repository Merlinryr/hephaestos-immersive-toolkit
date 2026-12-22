import test from "node:test";
import assert from "node:assert/strict";
import { presence, socket, watchdog } from "./index.ts";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const g = globalThis as any;
const page = new EventTarget();
g.addEventListener = page.addEventListener.bind(page);
g.document = { hidden: false };

test("presence: starts in attract, wakes on input, returns when idle", async () => {
  const abort = new AbortController();
  const seen: string[] = [];
  const p = presence(abort.signal, { after: 40, onChange: (s) => seen.push(s) });
  assert.equal(p.state, "attract");
  page.dispatchEvent(new Event("pointermove"));
  await wait(25);
  p.wake();
  await wait(25);
  assert.equal(p.state, "active");
  await wait(40);
  assert.deepEqual(seen, ["active", "attract"]);
  abort.abort();
  p.wake();
  assert.deepEqual(seen, ["active", "attract"]);
});

test("watchdog: reloads only when visible time stands still", async () => {
  const abort = new AbortController();
  const handle = { time: 0 };
  let reloads = 0;
  watchdog(handle, abort.signal, { timeout: 60, reload: () => void reloads++ });
  for (let i = 0; i < 6; i++) { handle.time++; await wait(20); }
  assert.equal(reloads, 0);
  g.document.hidden = true;
  await wait(120);
  assert.equal(reloads, 0);
  g.document.hidden = false;
  await wait(130);
  assert.ok(reloads >= 1);
  abort.abort();
  const n = reloads;
  await wait(130);
  assert.equal(reloads, n);
});

test("socket: parses JSON, ignores bad frames, reconnects, stops on abort", async () => {
  const sockets: any[] = [];
  g.WebSocket = class { constructor() { sockets.push(this); } close() { (this as any).onclose(); } };
  const abort = new AbortController();
  const seen: unknown[] = [];
  const s = socket("ws://x", (d) => seen.push(d), abort.signal, { retry: 5 });
  sockets[0].onopen();
  assert.equal(s.status, "open");
  sockets[0].onmessage({ data: "{bad" });
  sockets[0].onmessage({ data: '{"x":1}' });
  assert.deepEqual(seen, [{ x: 1 }]);
  sockets[0].onclose();
  assert.equal(s.status, "closed");
  await wait(30);
  assert.equal(sockets.length, 2);
  abort.abort();
  await wait(30);
  assert.equal(sockets.length, 2);
});
