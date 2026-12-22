import { detectColorFormat, hasAlphaFormat, isColorString } from "./color.ts";
import { isBezierTuple, isCurveData } from "./curve.ts";
import type { ColorSchema, ControlSchema, SelectOption, SelectOptions } from "./types.ts";

const COLOR_KEY = /color|tint|albedo|emissive|glow|bg|fog/i;

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object";
const isNumArr = (v: unknown, ...lens: number[]): v is number[] =>
  Array.isArray(v) && lens.includes(v.length) && v.every((n) => typeof n === "number" && Number.isFinite(n));

export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

const decimals = (n: number) => {
  const [m, e] = String(n).split("e");
  return Math.max(0, (m.split(".")[1]?.length ?? 0) - Number(e ?? 0));
};

export function snapStep(n: number, step?: number, min = 0): number {
  if (!step || !(step > 0)) return n;
  const v = min + Math.round((n - min) / step) * step;
  return Number(v.toFixed(Math.min(20, Math.max(decimals(step), decimals(min)))));
}

export function formatNumber(n: number, precision?: number): string {
  if (!Number.isFinite(n)) return String(n);
  const s = precision === undefined ? String(Number(n.toPrecision(12))) : n.toFixed(clamp(Math.round(precision), 0, 100));
  return /^-0(\.0*)?$/.test(s) ? s.slice(1) : s;
}

export function toLogNorm(value: number, min: number, max: number): number {
  const t = min > 0 && max > min ? Math.log(value / min) / Math.log(max / min) : (value - min) / (max - min);
  return Number.isFinite(t) ? clamp(t, 0, 1) : 0;
}

export function fromLogNorm(t: number, min: number, max: number): number {
  const u = Number.isFinite(t) ? clamp(t, 0, 1) : 0;
  return min > 0 && max > min ? min * (max / min) ** u : min + (max - min) * u;
}

export function cloneValue<T>(v: T): T {
  if (!v || typeof v !== "object") return v;
  if (Array.isArray(v)) return v.map(cloneValue) as T;
  if (ArrayBuffer.isView(v) && "slice" in v) return (v as unknown as { slice(): T }).slice();
  const out = Object.create(Object.getPrototypeOf(v));
  for (const k of Object.keys(v)) out[k] = cloneValue((v as Record<string, unknown>)[k]);
  return out;
}

export function valuesEqual(a: unknown, b: unknown): boolean {
  if (typeof a === "number" && typeof b === "number") return Object.is(a, b) || Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));
  if (a === b) return true;
  if (!isObj(a) || !isObj(b) || Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a);
  return ka.length === Object.keys(b).length && ka.every((k) => k in b && valuesEqual(a[k], b[k]));
}

export function normalizeOptions<T = unknown>(options: SelectOptions<T>): SelectOption<T>[] {
  if (Array.isArray(options)) {
    return (options as readonly unknown[]).map((o) =>
      isObj(o) ? { ...(o as SelectOption<T>) } : { label: String(o), value: o as T },
    );
  }
  return Object.entries(options as Record<string, T>).map(([label, value]) => ({ label, value }));
}

const stepFor = (span: number, ints: boolean) => (ints ? 1 : span > 0 ? 10 ** Math.floor(Math.log10(span / 100)) : 0.01);

const niceCeil = (x: number) => {
  const p = 10 ** Math.floor(Math.log10(x));
  return [1, 2, 5, 10].map((m) => m * p).find((v) => v >= x)!;
};

// |v| <= 1 (0 and 1 included) reads as a normalized float; ints > 1 step by 1.
function numberDefaults(vals: number[], intOk = true) {
  const a = Math.max(0, ...vals.map(Math.abs));
  const neg = vals.some((v) => v < 0);
  if (a <= 1) return { min: neg ? -1 : 0, max: 1, step: 0.01, precision: 2 };
  const ints = intOk && vals.every(Number.isInteger);
  const max = niceCeil(Math.max(a * 2, ints ? 10 : 0));
  const step = stepFor(max, ints);
  return { min: neg ? -max : 0, max, step, precision: decimals(step) };
}

const colorSchema = (v: unknown): ColorSchema => {
  const format = detectColorFormat(v);
  return { type: "color", format, alpha: hasAlphaFormat(format) };
};

const vecSchema = (vals: number[]): ControlSchema => {
  const { step, precision } = numberDefaults(vals, false);
  return { type: vals.length === 2 ? "vec2" : vals.length === 3 ? "vec3" : "vec4", step, precision };
};

function infer(key: string, value: unknown): ControlSchema {
  if (typeof value === "boolean") return { type: "toggle" };
  if (typeof value === "number") return Number.isFinite(value) ? { type: "number", slider: true, ...numberDefaults([value]) } : { type: "number" };
  if (typeof value === "string") return isColorString(value) ? colorSchema(value) : { type: "text" };
  if (isNumArr(value, 3, 4) && COLOR_KEY.test(key)) return colorSchema(value);
  if (isNumArr(value, 2, 3, 4)) return vecSchema(value);
  if (!isObj(value) || Array.isArray(value)) return { type: "text", readonly: true };
  const num = (k: string) => typeof value[k] === "number";
  if (num("r") && num("g") && num("b")) return colorSchema(value);
  if (isCurveData(value)) return { type: "curve", mode: "spline", interpolation: value.interpolation ?? "smooth" };
  if (num("min") && num("max")) return { type: "range", ...numberDefaults([value.min as number, value.max as number]) };
  if (num("x") && num("y")) {
    const keys = num("z") ? (num("w") ? ["x", "y", "z", "w"] : ["x", "y", "z"]) : ["x", "y"];
    return vecSchema(keys.map((k) => value[k] as number));
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null ? { type: "folder", expanded: true } : { type: "text", readonly: true };
}

export function inferSchema(key: string, value: unknown, explicit?: ControlSchema): ControlSchema {
  const base = infer(key, value);
  if (!explicit) return base;
  if (explicit.type === base.type) {
    const merged = { ...base, ...explicit } as ControlSchema & { step?: number; precision?: number };
    if ((explicit.type === "number" || explicit.type === "range") && explicit.step === undefined && explicit.min !== undefined && explicit.max !== undefined) {
      const span = explicit.max - explicit.min;
      const vals = isObj(value) ? [value.min, value.max] : [value];
      merged.step = stepFor(span, span > 1 && [explicit.min, explicit.max, ...vals].every(Number.isInteger));
    }
    if ((explicit as { precision?: number }).precision === undefined && merged.step !== undefined) merged.precision = decimals(merged.step);
    return merged;
  }
  if (explicit.type === "color") return { ...colorSchema(value), ...explicit };
  if (explicit.type === "curve") return { mode: isBezierTuple(value) ? "bezier" : "spline", ...explicit };
  return explicit;
}

export class HistoryStack<T> {
  readonly max: number;
  #undo: T[] = [];
  #redo: T[] = [];

  constructor(max = 50) {
    this.max = Math.max(1, max);
  }

  push(entry: T) {
    this.#undo.push(entry);
    if (this.#undo.length > this.max) this.#undo.shift();
    this.#redo.length = 0;
  }

  undo(): T | undefined {
    const e = this.#undo.pop();
    if (e !== undefined) this.#redo.push(e);
    return e;
  }

  redo(): T | undefined {
    const e = this.#redo.pop();
    if (e !== undefined) this.#undo.push(e);
    return e;
  }

  get canUndo() {
    return this.#undo.length > 0;
  }

  get canRedo() {
    return this.#redo.length > 0;
  }

  clear() {
    this.#undo.length = 0;
    this.#redo.length = 0;
  }
}
