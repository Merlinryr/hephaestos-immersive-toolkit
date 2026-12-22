import test from "node:test";
import assert from "node:assert/strict";
import {
  detectColorFormat, formatColor, hasAlphaFormat, hslaToRgba, hsvaToRgba, isColorString, isLightColor,
  parseColor, relativeLuminance, rgbaToHsla, rgbaToHsva, toHex,
} from "./color.ts";
import {
  BEZIER_PRESETS, CURVE_PRESETS, bakeCurveLUT, evalCubicBezier, evalSpline, insertCurvePoint, isBezierTuple,
  isCurveData, normalizeCurve, removeCurvePoint, sampleCurve, sortClampPoints,
} from "./curve.ts";
import {
  HistoryStack, clamp, cloneValue, formatNumber, fromLogNorm, inferSchema, normalizeOptions, snapStep, toLogNorm, valuesEqual,
} from "./infer.ts";
import type { ColorFormat, ColorRGBA, CurvePoint } from "./types.ts";

const near = (a: number, b: number, eps = 1e-6, msg?: string) => assert.ok(Math.abs(a - b) <= eps, msg ?? `${a} != ${b} (±${eps})`);
const nearColor = (a: ColorRGBA, b: ColorRGBA, eps: number, msg = "") => {
  for (const k of ["r", "g", "b", "a"] as const) near(a[k], b[k], eps, `${msg} ${k}: ${a[k]} != ${b[k]}`);
};
const samples = (f: (x: number) => number, n = 101) => Array.from({ length: n }, (_, i) => f(i / (n - 1)));
const monotone = (ys: number[], dir: 1 | -1) => ys.every((y, i) => i === 0 || (y - ys[i - 1]) * dir >= -1e-9);

// color

test("color: isColorString", () => {
  for (const s of ["#fff", "#ffff", "#a1b2c3", "#a1b2c3d4", " #ABC ", "rgb(1, 2, 3)", "rgba(1,2,3,0.5)", "hsl(20 50% 50%)", "hsla(20, 50%, 50%, 1)"]) {
    assert.ok(isColorString(s), s);
  }
  for (const s of ["", "red", "#ff", "#12345", "#ggg", "rgb", "cmyk(0,0,0,0)", "hello world", "#fffffffff"]) {
    assert.ok(!isColorString(s), s);
  }
});

test("color: detectColorFormat", () => {
  const cases: [unknown, ColorFormat][] = [
    ["#abc", "hex"], ["#abcd", "hexa"], ["#aabbcc", "hex"], ["#aabbccdd", "hexa"],
    ["rgb(1,2,3)", "rgb"], ["RGBA(1,2,3,.5)", "rgba"], ["hsl(1,2%,3%)", "hsl"], ["hsla(1,2%,3%,.5)", "hsla"],
    [[0.1, 0.2, 0.3], "rgb01"], [[0.1, 0.2, 0.3, 1], "rgba01"], [[10, 20, 30], "rgb255"], [[10, 20, 30, 0.5], "rgba255"],
    [{ r: 0.1, g: 0.2, b: 0.3 }, "obj01"], [{ r: 0.1, g: 0.2, b: 0.3, a: 1 }, "obj01a"],
    [{ r: 10, g: 20, b: 30 }, "obj255"], [{ r: 10, g: 20, b: 30, a: 0.5 }, "obj255a"],
    [42, "hex"], [null, "hex"],
  ];
  for (const [v, f] of cases) assert.equal(detectColorFormat(v), f, JSON.stringify(v));
});

test("color: parse/format round-trip for all 14 formats", () => {
  const c: ColorRGBA = { r: 0.8, g: 0.4, b: 0.2, a: 0.6 };
  const formats: ColorFormat[] = ["hex", "hexa", "rgb", "rgba", "hsl", "hsla", "rgb01", "rgba01", "rgb255", "rgba255", "obj01", "obj01a", "obj255", "obj255a"];
  for (const f of formats) {
    const v = formatColor(c, f);
    assert.equal(detectColorFormat(v), f, `detect ${f}: ${JSON.stringify(v)}`);
    const alpha = hasAlphaFormat(f);
    nearColor(parseColor(v), { ...c, a: alpha ? c.a : 1 }, 1 / 255 + 1e-6, f);
    assert.deepEqual(formatColor(parseColor(v), f), v, `stable ${f}`);
  }
  assert.equal(formatColor(c, "hex"), "#cc6633");
  assert.equal(formatColor(c, "rgba"), "rgba(204, 102, 51, 0.6)");
  assert.equal(formatColor(c, "hsl"), "hsl(20, 60%, 50%)");
  assert.deepEqual(formatColor(c, "obj255a"), { r: 204, g: 102, b: 51, a: 0.6 });
});

test("color: parseColor variants", () => {
  nearColor(parseColor("#f80"), { r: 1, g: 0x88 / 255, b: 0, a: 1 }, 1e-9);
  nearColor(parseColor("#ff000080"), { r: 1, g: 0, b: 0, a: 128 / 255 }, 1e-9);
  nearColor(parseColor("rgb(100% 50% 0% / 50%)"), { r: 1, g: 0.5, b: 0, a: 0.5 }, 1e-9);
  nearColor(parseColor("hsl(0.5turn, 100%, 50%)"), { r: 0, g: 1, b: 1, a: 1 }, 1e-9);
  nearColor(parseColor([255, 0, 0, 128]), { r: 1, g: 0, b: 0, a: 128 / 255 }, 1e-9);
});

test("color: bad inputs never yield NaN and clamp to 0..1", () => {
  const bad: unknown[] = [
    undefined, null, 42, "", "garbage", "#zzz", "rgb(nan, 300, -5)", "rgba(1,2)", "hsl(abc, 50%, 50%)", "hsla(10, 500%, -20%, 9)",
    [NaN, Infinity, -1], [-5, 2, 0.5, NaN], ["x", "y", "z"], [], { r: "x", g: null, b: undefined }, { r: -1, g: 1e9, b: 0.5, a: -3 },
  ];
  for (const v of bad) {
    const c = parseColor(v);
    for (const k of ["r", "g", "b", "a"] as const) {
      assert.ok(Number.isFinite(c[k]) && c[k] >= 0 && c[k] <= 1, `${JSON.stringify(v)} -> ${k}=${c[k]}`);
    }
  }
});

test("color: hsva and hsla round-trips", () => {
  const colors: ColorRGBA[] = [
    { r: 0.8, g: 0.4, b: 0.2, a: 0.6 }, { r: 0, g: 0, b: 0, a: 1 }, { r: 1, g: 1, b: 1, a: 0 },
    { r: 0.1, g: 0.9, b: 0.5, a: 1 }, { r: 0.3, g: 0.3, b: 0.7, a: 0.25 }, { r: 1, g: 0, b: 0.0001, a: 1 },
  ];
  for (const c of colors) {
    nearColor(hsvaToRgba(rgbaToHsva(c)), c, 1e-9, "hsva");
    nearColor(hslaToRgba(rgbaToHsla(c)), c, 1e-9, "hsla");
  }
  assert.deepEqual(rgbaToHsva({ r: 1, g: 0, b: 0, a: 1 }), { h: 0, s: 1, v: 1, a: 1 });
  near(rgbaToHsla({ r: 0, g: 0, b: 1, a: 1 }).h, 240);
  nearColor(hsvaToRgba({ h: 480, s: 1, v: 1, a: 1 }), hsvaToRgba({ h: 120, s: 1, v: 1, a: 1 }), 1e-9, "hue wrap");
});

test("color: luminance and light/dark", () => {
  const black = parseColor("#000"), white = parseColor("#fff"), amber = parseColor("#ffbf00"), deepAmber = parseColor("#604000");
  near(relativeLuminance(black), 0);
  near(relativeLuminance(white), 1);
  const l = relativeLuminance(amber);
  assert.ok(l > 0 && l < 1);
  assert.equal(isLightColor(black), false);
  assert.equal(isLightColor(white), true);
  assert.equal(isLightColor(amber), true);
  assert.equal(isLightColor(deepAmber), false);
});

test("color: hasAlphaFormat and toHex", () => {
  for (const f of ["hexa", "rgba", "hsla", "rgba01", "rgba255", "obj01a", "obj255a"] as ColorFormat[]) assert.ok(hasAlphaFormat(f), f);
  for (const f of ["hex", "rgb", "hsl", "rgb01", "rgb255", "obj01", "obj255"] as ColorFormat[]) assert.ok(!hasAlphaFormat(f), f);
  assert.equal(toHex({ r: 1, g: 0.5, b: 0, a: 0.5 }), "#ff8000");
  assert.equal(toHex({ r: 1, g: 0.5, b: 0, a: 0.5 }, true), "#ff800080");
  assert.equal(toHex({ r: 2, g: -1, b: NaN, a: 1 }), "#ff0000");
});

// curve

test("curve: type guards and normalizeCurve", () => {
  assert.ok(isBezierTuple([0, 0, 1, 1]));
  assert.ok(!isBezierTuple([0, 0, 1]));
  assert.ok(!isBezierTuple([0, NaN, 1, 1]));
  assert.ok(!isBezierTuple("0,0,1,1"));
  assert.ok(isCurveData({ points: [{ x: 0, y: 0 }] }));
  assert.ok(isCurveData({ points: [] }));
  assert.ok(!isCurveData({ points: [{ x: 0 }] }));
  assert.ok(!isCurveData({ points: [null] }));
  assert.ok(!isCurveData(null));

  assert.deepEqual(normalizeCurve([-1, 0.5, 2, 1.5]), [0, 0.5, 1, 1.5]);
  assert.deepEqual(normalizeCurve(undefined, "bezier"), [0, 0, 1, 1]);
  assert.deepEqual(normalizeCurve([0, 0, 1, 1], "spline"), { points: [{ x: 0, y: 0 }, { x: 1, y: 1 }], interpolation: "smooth" });
  assert.deepEqual(normalizeCurve({ points: [{ x: 0.8, y: 2 }, { x: 0.2, y: -1 }, { x: 0.5, y: 0.5 }] }), {
    points: [{ x: 0, y: 0 }, { x: 0.5, y: 0.5 }, { x: 1, y: 1 }],
    interpolation: "smooth",
  });
  assert.equal((normalizeCurve({ points: [] }, undefined, "linear") as { interpolation: string }).interpolation, "linear");
  assert.equal((normalizeCurve("junk", undefined, "linear") as { interpolation: string }).interpolation, "linear");
});

test("curve: evalCubicBezier endpoints, monotonicity, spring overshoot", () => {
  for (const [name, [x1, y1, x2, y2]] of Object.entries(BEZIER_PRESETS)) {
    assert.equal(evalCubicBezier(x1, y1, x2, y2, 0), 0, name);
    assert.equal(evalCubicBezier(x1, y1, x2, y2, 1), 1, name);
    assert.equal(evalCubicBezier(x1, y1, x2, y2, -1), 0, name);
    assert.equal(evalCubicBezier(x1, y1, x2, y2, NaN), 0, name);
    assert.equal(evalCubicBezier(x1, y1, x2, y2, 2), 1, name);
  }
  for (const name of ["linear", "ease", "easeIn", "easeOut", "easeInOut"]) {
    const [x1, y1, x2, y2] = BEZIER_PRESETS[name];
    const ys = samples((x) => evalCubicBezier(x1, y1, x2, y2, x));
    assert.ok(monotone(ys, 1), name);
    assert.ok(ys.every((y) => y >= -1e-9 && y <= 1 + 1e-9), name);
  }
  near(evalCubicBezier(0, 0, 1, 1, 0.37), 0.37, 1e-5);
  near(evalCubicBezier(0.42, 0, 0.58, 1, 0.5), 0.5, 1e-5);
  const [x1, y1, x2, y2] = BEZIER_PRESETS.spring;
  assert.ok(Math.max(...samples((x) => evalCubicBezier(x1, y1, x2, y2, x))) > 1);
});

test("curve: evalSpline linear, smooth, and preset bounds", () => {
  const line: CurvePoint[] = [{ x: 0, y: 0 }, { x: 1, y: 1 }];
  near(evalSpline(line, 0.3, "linear"), 0.3);
  near(evalSpline(line, 0.3, "smooth"), 0.3);
  assert.equal(evalSpline([], 0.4), 0.4);
  assert.equal(evalSpline([{ x: 0.5, y: 0.7 }], 0.1), 0.7);
  for (const interp of ["linear", "smooth"] as const) {
    const pts = CURVE_PRESETS.ease.points;
    assert.equal(evalSpline(pts, 0, interp), 0);
    assert.equal(evalSpline(pts, 1, interp), 1);
    assert.equal(evalSpline(pts, -1, interp), 0);
    assert.equal(evalSpline(pts, 2, interp), 1);
    near(evalSpline(pts, 0.4, interp), 0.75);
  }

  const bell = CURVE_PRESETS.bell;
  const ys = samples((x) => evalSpline(bell.points, x, bell.interpolation));
  assert.ok(ys.every((y) => y >= 0 && y <= 1 + 1e-9));
  assert.ok(monotone(ys.slice(0, 51), 1) && monotone(ys.slice(50), -1));
  near(ys[50], 1);

  const s = CURVE_PRESETS.sCurve;
  const sy = samples((x) => evalSpline(s.points, x, s.interpolation));
  assert.ok(monotone(sy, 1) && sy.every((y) => y >= 0 && y <= 1));

  const inv = CURVE_PRESETS.inverse;
  const iy = samples((x) => evalSpline(inv.points, x, inv.interpolation));
  assert.ok(monotone(iy, -1));
  assert.deepEqual([iy[0], iy[100]], [1, 0]);
});

test("curve: bakeCurveLUT matches sampleCurve", () => {
  for (const curve of [CURVE_PRESETS.sCurve, CURVE_PRESETS.bell, BEZIER_PRESETS.easeInOut, BEZIER_PRESETS.spring]) {
    const lut = bakeCurveLUT(curve, 16);
    assert.ok(lut instanceof Float32Array);
    assert.equal(lut.length, 16);
    assert.equal(lut[0], Math.fround(sampleCurve(curve, 0)));
    assert.equal(lut[15], Math.fround(sampleCurve(curve, 1)));
    lut.forEach((v, i) => assert.equal(v, Math.fround(sampleCurve(curve, i / 15))));
  }
  assert.equal(bakeCurveLUT(BEZIER_PRESETS.linear).length, 64);
  assert.equal(bakeCurveLUT(BEZIER_PRESETS.linear, 1).length, 2);
  assert.equal(bakeCurveLUT(BEZIER_PRESETS.linear, NaN).length, 2);
});

test("curve: sortClampPoints, insert, remove (endpoints protected)", () => {
  assert.deepEqual(sortClampPoints([]), [{ x: 0, y: 0 }, { x: 1, y: 1 }]);
  assert.deepEqual(sortClampPoints([{ x: 0.4, y: 0.3 }]), [{ x: 0, y: 0.3 }, { x: 1, y: 0.3 }]);
  assert.deepEqual(sortClampPoints([{ x: 0.9, y: 2 }, { x: 0.5, y: 0.5 }, { x: 0.1, y: -1 }]), [
    { x: 0, y: 0 }, { x: 0.5, y: 0.5 }, { x: 1, y: 1 },
  ]);
  const input = [{ x: 0.2, y: 0.1 }, { x: 0.6, y: 0.9 }];
  sortClampPoints(input);
  assert.deepEqual(input, [{ x: 0.2, y: 0.1 }, { x: 0.6, y: 0.9 }], "input not mutated");

  const pts: CurvePoint[] = [{ x: 0, y: 0 }, { x: 0.5, y: 0.8 }, { x: 1, y: 1 }];
  const added = insertCurvePoint(pts, 0.25, 0.4);
  assert.deepEqual(added.map((p) => p.x), [0, 0.25, 0.5, 1]);
  assert.equal(pts.length, 3);

  for (const i of [0, 2, -1, 9]) {
    const same = removeCurvePoint(pts, i);
    assert.deepEqual(same, pts);
    assert.notEqual(same, pts);
  }
  assert.deepEqual(removeCurvePoint(pts, 1), [{ x: 0, y: 0 }, { x: 1, y: 1 }]);
});

// infer

test("infer: clamp, snapStep, formatNumber", () => {
  assert.equal(clamp(5, 0, 1), 1);
  assert.equal(clamp(-5, 0, 1), 0);
  assert.equal(clamp(0.5, 0, 1), 0.5);
  assert.equal(snapStep(0.3, 0.1), 0.3);
  assert.equal(snapStep(0.123, 0.05), 0.1);
  assert.equal(snapStep(0.7 + 0.1, 0.1), 0.8);
  assert.equal(snapStep(6.2, 2, 1), 7);
  assert.equal(snapStep(1.2345, 0.001, 0.0005), 1.2345);
  assert.equal(snapStep(5.5, 0), 5.5);
  assert.equal(snapStep(5.5, undefined), 5.5);
  assert.equal(snapStep(5.5, -1), 5.5);

  assert.equal(formatNumber(-0), "0");
  assert.equal(formatNumber(-0, 2), "0.00");
  assert.equal(formatNumber(-0.0001, 2), "0.00");
  assert.equal(formatNumber(-0.5, 1), "-0.5");
  assert.equal(formatNumber(0.1 + 0.2), "0.3");
  assert.equal(formatNumber(1 - 0.9), "0.1");
  assert.equal(formatNumber(1.5, 2), "1.50");
  assert.equal(formatNumber(1.5, -3), "2");
  assert.equal(formatNumber(Infinity), "Infinity");
  assert.equal(formatNumber(NaN), "NaN");
});

test("infer: toLogNorm/fromLogNorm round-trip", () => {
  for (const v of [0.04, 0.1, 0.2, 0.5, 1]) near(fromLogNorm(toLogNorm(v, 0.04, 1), 0.04, 1), v, 1e-12);
  near(toLogNorm(0.2, 0.04, 1), 0.5, 1e-12);
  assert.equal(toLogNorm(5, 0.04, 1), 1);
  assert.equal(toLogNorm(0.001, 0.04, 1), 0);
  assert.equal(toLogNorm(-1, 0.04, 1), 0);
  near(toLogNorm(5, 0, 10), 0.5);
  near(fromLogNorm(0.25, -1, 1), -0.5);
  assert.equal(fromLogNorm(NaN, 0.04, 1), 0.04);
  assert.equal(fromLogNorm(2, 0.04, 1), 1);
});

test("infer: cloneValue and valuesEqual", () => {
  const src = { a: [1, { b: 2 }], c: { d: new Float32Array([1, 2]) }, e: "x", f: null };
  const copy = cloneValue(src);
  assert.deepEqual(copy, src);
  assert.notEqual(copy.a, src.a);
  assert.notEqual(copy.a[1], src.a[1]);
  assert.notEqual(copy.c.d, src.c.d);
  assert.ok(copy.c.d instanceof Float32Array);
  class P { x = 1; }
  assert.ok(cloneValue(new P()) instanceof P);
  assert.equal(cloneValue(3), 3);

  assert.ok(valuesEqual(0.1 + 0.2, 0.3));
  assert.ok(valuesEqual(NaN, NaN));
  assert.ok(!valuesEqual(1, 1.001));
  assert.ok(valuesEqual({ a: [1, { b: 0.30000000001 }] }, { a: [1, { b: 0.3 }] }));
  assert.ok(!valuesEqual({ a: [1, { b: 2 }] }, { a: [1, { b: 3 }] }));
  assert.ok(!valuesEqual([1, 2], [1, 2, 3]));
  assert.ok(!valuesEqual([1], { 0: 1 }));
  assert.ok(!valuesEqual({ a: 1 }, { b: 1 }));
  assert.ok(!valuesEqual(1, "1"));
  assert.ok(!valuesEqual(null, {}));
});

test("infer: normalizeOptions", () => {
  assert.deepEqual(normalizeOptions(["a", "b"]), [{ label: "a", value: "a" }, { label: "b", value: "b" }]);
  assert.deepEqual(normalizeOptions([1, 2]), [{ label: "1", value: 1 }, { label: "2", value: 2 }]);
  const objs = [{ label: "X", value: 3, disabled: true }];
  const out = normalizeOptions(objs);
  assert.deepEqual(out, objs);
  assert.notEqual(out[0], objs[0]);
  assert.deepEqual(normalizeOptions({ Low: 1, High: 2 }), [{ label: "Low", value: 1 }, { label: "High", value: 2 }]);
});

test("infer: inferSchema colors", () => {
  assert.deepEqual(inferSchema("tint", "#ff0000"), { type: "color", format: "hex", alpha: false });
  assert.deepEqual(inferSchema("anything", "#ff000080"), { type: "color", format: "hexa", alpha: true });
  assert.deepEqual(inferSchema("c", "rgba(1, 2, 3, 0.5)"), { type: "color", format: "rgba", alpha: true });
  assert.deepEqual(inferSchema("albedo", [1, 0.5, 0.2]), { type: "color", format: "rgb01", alpha: false });
  assert.deepEqual(inferSchema("bgColor", [0.1, 0.2, 0.3, 1]), { type: "color", format: "rgba01", alpha: true });
  assert.deepEqual(inferSchema("glow", [10, 20, 30]), { type: "color", format: "rgb255", alpha: false });
  assert.deepEqual(inferSchema("whatever", { r: 1, g: 0, b: 0, a: 1 }), { type: "color", format: "obj01a", alpha: true });
  assert.equal(inferSchema("position", [1, 0.5, 0.2]).type, "vec3");
});

test("infer: inferSchema vectors, range, curve, primitives", () => {
  assert.deepEqual(inferSchema("offset", [0.1, -0.2]), { type: "vec2", step: 0.01, precision: 2 });
  assert.equal(inferSchema("dir", [0, 1, 0]).type, "vec3");
  assert.equal(inferSchema("q", [0, 0, 0, 1]).type, "vec4");
  assert.equal(inferSchema("p", { x: 1, y: 2 }).type, "vec2");
  assert.equal(inferSchema("p", { x: 1, y: 2, z: 3 }).type, "vec3");
  assert.equal(inferSchema("p", { x: 1, y: 2, z: 3, w: 4 }).type, "vec4");
  assert.deepEqual(inferSchema("p", [12.5, 3]), { type: "vec2", step: 0.1, precision: 1 });

  assert.deepEqual(inferSchema("band", { min: 0.15, max: 0.85 }), { type: "range", min: 0, max: 1, step: 0.01, precision: 2 });
  assert.deepEqual(inferSchema("falloff", { points: [{ x: 0, y: 1 }, { x: 1, y: 0 }] }), { type: "curve", mode: "spline", interpolation: "smooth" });
  assert.deepEqual(inferSchema("falloff", { points: [], interpolation: "linear" }), { type: "curve", mode: "spline", interpolation: "linear" });

  assert.deepEqual(inferSchema("on", true), { type: "toggle" });
  assert.deepEqual(inferSchema("t", 0.5), { type: "number", slider: true, min: 0, max: 1, step: 0.01, precision: 2 });
  assert.deepEqual(inferSchema("t", -0.5), { type: "number", slider: true, min: -1, max: 1, step: 0.01, precision: 2 });
  assert.deepEqual(inferSchema("t", 1), { type: "number", slider: true, min: 0, max: 1, step: 0.01, precision: 2 });
  assert.deepEqual(inferSchema("count", 5), { type: "number", slider: true, min: 0, max: 10, step: 1, precision: 0 });
  assert.deepEqual(inferSchema("count", 37), { type: "number", slider: true, min: 0, max: 100, step: 1, precision: 0 });
  assert.deepEqual(inferSchema("big", 2500), { type: "number", slider: true, min: 0, max: 5000, step: 1, precision: 0 });
  assert.deepEqual(inferSchema("big", 1234.5), { type: "number", slider: true, min: 0, max: 5000, step: 10, precision: 0 });
  assert.deepEqual(inferSchema("speed", -3.5), { type: "number", slider: true, min: -10, max: 10, step: 0.1, precision: 1 });

  assert.deepEqual(inferSchema("label", "hello"), { type: "text" });
  assert.deepEqual(inferSchema("list", [1, 2, 3, 4, 5]), { type: "text", readonly: true });
  assert.deepEqual(inferSchema("map", new Map()), { type: "text", readonly: true });
  assert.deepEqual(inferSchema("nested", { a: 1, b: { c: 2 } }), { type: "folder", expanded: true });
  assert.deepEqual(inferSchema("bare", Object.create(null)), { type: "folder", expanded: true });
});

test("infer: inferSchema explicit overrides", () => {
  assert.deepEqual(inferSchema("roughness", 0.5, { type: "number", min: 0.04, max: 1, scale: "log" }), {
    type: "number", slider: true, min: 0.04, max: 1, step: 0.001, precision: 3, scale: "log",
  });
  assert.deepEqual(inferSchema("exposure", 1, { type: "number", min: 0, max: 3, step: 0.05 }), {
    type: "number", slider: true, min: 0, max: 3, step: 0.05, precision: 2,
  });
  assert.deepEqual(inferSchema("count", 5, { type: "number", min: 0, max: 20 }), {
    type: "number", slider: true, min: 0, max: 20, step: 1, precision: 0,
  });
  assert.equal((inferSchema("x", 0.5, { type: "number", precision: 4 }) as { precision?: number }).precision, 4);
  assert.deepEqual(inferSchema("band", { min: 2, max: 8 }, { type: "range", min: 0, max: 10 }), {
    type: "range", min: 0, max: 10, step: 1, precision: 0,
  });

  const select = { type: "select" as const, options: ["a", "b"], label: "Palette" };
  assert.deepEqual(inferSchema("palette", "a", select), select);
  assert.deepEqual(inferSchema("hex", "#fff", { type: "text" }), { type: "text" });
  assert.deepEqual(inferSchema("show", true, { type: "checkbox" }), { type: "checkbox" });
  assert.deepEqual(inferSchema("c", [1, 0, 0, 1], { type: "color", label: "C" }), { type: "color", format: "rgba01", alpha: true, label: "C" });
  assert.deepEqual(inferSchema("ease", [0, 0, 1, 1], { type: "curve" }), { type: "curve", mode: "bezier" });
  assert.deepEqual(inferSchema("ease", { points: [] }, { type: "curve" }), { type: "curve", mode: "spline", interpolation: "smooth" });
  assert.deepEqual(inferSchema("ease", [0, 0, 1, 1], { type: "curve", mode: "spline" }), { type: "curve", mode: "spline" });
  assert.deepEqual(inferSchema("inf", Infinity), { type: "number" });
  assert.deepEqual(inferSchema("nan", NaN), { type: "number" });
  near(parseColor([1, 0, 0], "rgb255").r, 1 / 255, 1e-6);
  assert.equal(parseColor([2, 0.5, 0], "rgb01").r, 1);
  assert.equal(parseColor([2, 0.5, 0], "rgb01").g, 0.5);
});

test("infer: HistoryStack", () => {
  const h = new HistoryStack<number>(3);
  assert.equal(h.canUndo, false);
  assert.equal(h.undo(), undefined);
  assert.equal(h.redo(), undefined);
  h.push(1);
  h.push(2);
  assert.equal(h.undo(), 2);
  assert.equal(h.canRedo, true);
  assert.equal(h.redo(), 2);
  assert.equal(h.undo(), 2);
  h.push(3);
  assert.equal(h.canRedo, false, "redo cleared on push");
  for (const n of [4, 5, 6]) h.push(n);
  assert.deepEqual([h.undo(), h.undo(), h.undo(), h.undo()], [6, 5, 4, undefined], "oldest evicted at max");
  assert.deepEqual([h.redo(), h.redo()], [4, 5]);
  h.clear();
  assert.equal(h.canUndo, false);
  assert.equal(h.canRedo, false);
  assert.equal(new HistoryStack(0).max, 1);
  assert.equal(new HistoryStack().max, 50);
});

// ssr

test("ssr: index imports without DOM globals", async () => {
  assert.equal(typeof (globalThis as { document?: unknown }).document, "undefined");
  const mod = await import("./index.ts");
  for (const k of ["attach", "configure", "createPanel", "inferSchema", "parseColor", "formatColor", "detectColorFormat", "sampleCurve", "bakeCurveLUT", "ensureStyles"] as const) {
    assert.equal(typeof mod[k], "function", k);
  }
  assert.equal(typeof mod.DEBUG_CSS, "string");
  assert.equal(typeof mod.configure({}).attach, "function");
});
