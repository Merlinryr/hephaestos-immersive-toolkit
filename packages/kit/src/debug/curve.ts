import type { BezierTuple, CurveData, CurveInterpolation, CurvePoint, CurveValue } from "./types.ts";

const unit = (n: number) => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0);

export const BEZIER_PRESETS: Record<string, BezierTuple> = {
  linear: [0, 0, 1, 1],
  ease: [0.25, 0.1, 0.25, 1],
  easeIn: [0.42, 0, 1, 1],
  easeOut: [0, 0, 0.58, 1],
  easeInOut: [0.42, 0, 0.58, 1],
  spring: [0.34, 1.56, 0.64, 1],
};

export const CURVE_PRESETS: Record<string, CurveData> = {
  linear: { points: [{ x: 0, y: 0 }, { x: 1, y: 1 }], interpolation: "linear" },
  ease: { points: [{ x: 0, y: 0 }, { x: 0.4, y: 0.75 }, { x: 1, y: 1 }], interpolation: "smooth" },
  sCurve: { points: [{ x: 0, y: 0 }, { x: 0.25, y: 0.1 }, { x: 0.75, y: 0.9 }, { x: 1, y: 1 }], interpolation: "smooth" },
  bell: { points: [{ x: 0, y: 0 }, { x: 0.5, y: 1 }, { x: 1, y: 0 }], interpolation: "smooth" },
  inverse: { points: [{ x: 0, y: 1 }, { x: 1, y: 0 }], interpolation: "linear" },
};

export const isBezierTuple = (v: unknown): v is BezierTuple =>
  Array.isArray(v) && v.length === 4 && v.every((n) => typeof n === "number" && Number.isFinite(n));

export const isCurveData = (v: unknown): v is CurveData =>
  !!v &&
  typeof v === "object" &&
  Array.isArray((v as CurveData).points) &&
  (v as CurveData).points.every((p) => !!p && typeof p.x === "number" && typeof p.y === "number");

export function sortClampPoints(points: readonly CurvePoint[]): CurvePoint[] {
  const out = points.map((p) => ({ x: unit(p.x), y: unit(p.y) })).sort((a, b) => a.x - b.x);
  if (out.length === 0) return [{ x: 0, y: 0 }, { x: 1, y: 1 }];
  if (out.length === 1) return [{ x: 0, y: out[0].y }, { x: 1, y: out[0].y }];
  out[0].x = 0;
  out[out.length - 1].x = 1;
  return out;
}

export function normalizeCurve(v: unknown, mode?: "spline" | "bezier", interpolation?: CurveInterpolation): CurveValue {
  if (mode !== "spline" && isBezierTuple(v)) return [unit(v[0]), v[1], unit(v[2]), v[3]];
  if (mode !== "bezier" && isCurveData(v)) {
    return { points: sortClampPoints(v.points), interpolation: v.interpolation ?? interpolation ?? "smooth" };
  }
  if (mode === "bezier") return [...BEZIER_PRESETS.linear];
  return { points: [{ x: 0, y: 0 }, { x: 1, y: 1 }], interpolation: interpolation ?? "smooth" };
}

// CSS cubic-bezier: solve x(t) = x, return y(t). y is never clamped so spring overshoot survives.
export function evalCubicBezier(x1: number, y1: number, x2: number, y2: number, x: number): number {
  if (!(x > 0)) return 0;
  if (x >= 1) return 1;
  x1 = unit(x1);
  x2 = unit(x2);
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
  const sx = (t: number) => ((ax * t + bx) * t + cx) * t;
  let t = x;
  for (let i = 0; i < 8; i++) {
    const err = sx(t) - x;
    if (Math.abs(err) < 1e-7) return ((ay * t + by) * t + cy) * t;
    const d = (3 * ax * t + 2 * bx) * t + cx;
    if (Math.abs(d) < 1e-6) break;
    t -= err / d;
  }
  let lo = 0, hi = 1;
  t = x;
  for (let i = 0; i < 40 && hi - lo > 1e-7; i++) {
    if (sx(t) < x) lo = t;
    else hi = t;
    t = (lo + hi) / 2;
  }
  return ((ay * t + by) * t + cy) * t;
}

// Fritsch-Carlson monotone cubic Hermite: no overshoot between points.
export function evalSpline(points: readonly CurvePoint[], x: number, interpolation: CurveInterpolation = "smooth"): number {
  const n = points.length;
  if (n === 0) return unit(x);
  if (n === 1 || !(x > points[0].x)) return points[0].y;
  if (x >= points[n - 1].x) return points[n - 1].y;
  let i = 0;
  while (i < n - 2 && x >= points[i + 1].x) i++;
  const p0 = points[i], p1 = points[i + 1], h = p1.x - p0.x;
  if (h <= 0) return p1.y;
  const t = (x - p0.x) / h;
  if (interpolation === "linear" || n === 2) return p0.y + (p1.y - p0.y) * t;
  const slope = (k: number) => {
    const dx = points[k + 1].x - points[k].x;
    return dx > 0 ? (points[k + 1].y - points[k].y) / dx : 0;
  };
  const tangent = (k: number) => {
    if (k === 0) return slope(0);
    if (k === n - 1) return slope(n - 2);
    const a = slope(k - 1), b = slope(k);
    return a * b <= 0 ? 0 : (a + b) / 2;
  };
  const d = slope(i);
  let m0 = tangent(i), m1 = tangent(i + 1);
  if (d === 0) m0 = m1 = 0;
  else {
    const a = m0 / d, b = m1 / d, s = a * a + b * b;
    if (s > 9) {
      const tau = 3 / Math.sqrt(s);
      m0 = tau * a * d;
      m1 = tau * b * d;
    }
  }
  const t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * p0.y + (t3 - 2 * t2 + t) * h * m0 + (-2 * t3 + 3 * t2) * p1.y + (t3 - t2) * h * m1;
}

export const sampleCurve = (curve: CurveValue, t: number) =>
  isBezierTuple(curve) ? evalCubicBezier(curve[0], curve[1], curve[2], curve[3], t) : evalSpline(curve.points, t, curve.interpolation);

export function bakeCurveLUT(curve: CurveValue, samples = 64): Float32Array {
  const n = Math.max(2, Math.floor(samples) || 2);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = sampleCurve(curve, i / (n - 1));
  return out;
}

export const insertCurvePoint = (points: readonly CurvePoint[], x: number, y: number) =>
  sortClampPoints([...points, { x, y }]);

export const removeCurvePoint = (points: readonly CurvePoint[], index: number) =>
  index <= 0 || index >= points.length - 1 ? points.slice() : points.filter((_, i) => i !== index);
