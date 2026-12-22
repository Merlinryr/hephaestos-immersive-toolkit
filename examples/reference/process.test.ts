import test from "node:test";
import assert from "node:assert/strict";
import { colorName, END, fit, forge, oxide, START } from "./process.ts";

test("the bar runs through every state in order", () => {
  const at = (t: number) => forge(t);
  assert.deepEqual(at(START), { celsius: 20, twist: 0, bend: 0, polish: 0, film: 0, night: 0 });
  assert.equal(at(1.9).celsius, 1200);
  assert.equal(at(2.9).twist, 1);
  assert.equal(at(3.9).bend, 1);
  assert.equal(at(4.35).celsius, 20);
  assert.equal(at(END).night, 0);
  assert.equal([0.5, 1.9, 4.35, END].map((t) => colorName(at(t))).join(), "Grey,Yellow,Grey,Blue");
});

test("no state jumps between chapters", () => {
  for (let t = START; t < END; t += 0.001) {
    const [a, b] = [forge(t), forge(t + 0.001)];
    assert.ok(Math.abs(a.celsius - b.celsius) < 10, `celsius at ${t}`);
    for (const k of ["twist", "bend", "polish", "night"] as const) assert.ok(Math.abs(a[k] - b[k]) < 0.02, `${k} at ${t}`);
  }
});

test("oxide grows with heat; fit keeps the bar inside its slot", () => {
  assert.equal(oxide(20), 0);
  assert.equal(oxide(220), 46);
  assert.equal(oxide(900), 78);
  assert.ok(Math.abs(fit({ cx: 0, cy: 0, w: 1, h: 2 }, 0, 2) * 2.3 - 2) < 1e-9);
});
