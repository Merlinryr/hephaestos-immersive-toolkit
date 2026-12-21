import { test } from "node:test";
import assert from "node:assert/strict";
import { createDevicePool } from "../src/shell/device.ts";

const fake = () => {
  const made: any[] = [];
  const request = async () => {
    let lose!: (i: any) => void;
    const d = {
      destroyed: 0,
      lost: new Promise<any>((r) => (lose = r)),
      destroy() { d.destroyed++; lose({ reason: "destroyed" }); },
      lose: () => lose({ reason: "unknown" }),
    };
    made.push(d);
    return d;
  };
  return { made, acquire: createDevicePool(request, 0) };
};
const tick = () => new Promise((r) => setTimeout(r, 0));

test("shares one device, destroys at zero", async () => {
  const { made, acquire } = fake();
  const a = (await acquire(() => {}))!;
  const b = (await acquire(() => {}))!;
  assert.equal(a.device, b.device);
  a.release();
  a.release();
  assert.equal(made[0].destroyed, 0);
  b.release();
  await tick();
  assert.equal(made[0].destroyed, 1);
  const c = (await acquire(() => {}))!;
  assert.notEqual(c.device, made[0]);
});

test("loss notifies every mount, next acquire is fresh", async () => {
  const { made, acquire } = fake();
  const hits: number[] = [];
  const a = (await acquire(() => hits.push(1)))!;
  await acquire(() => hits.push(2));
  made[0].lose();
  await tick();
  assert.deepEqual(hits, [1, 2]);
  const c = (await acquire(() => {}))!;
  assert.notEqual(c.device, a.device);
});

test("null device releases", async () => {
  const acquire = createDevicePool(async () => null);
  assert.equal(await acquire(() => {}), undefined);
});

test("destroy then mount reuses the device", async () => {
  const { made, acquire } = fake();
  const a = (await acquire(() => {}))!;
  a.release();
  const b = (await acquire(() => {}))!;
  await tick();
  assert.equal(b.device, a.device);
  assert.equal(made[0].destroyed, 0);
});
