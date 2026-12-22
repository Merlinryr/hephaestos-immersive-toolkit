import type { ColorFormat, ColorRGBA, ColorValue } from "./types.ts";
import { hexToRgba } from "../utils/color.ts";

const HEX = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const FN = /^(rgba?|hsla?)\(\s*([^)]*)\)$/i;
const ALPHA_FORMATS = new Set<ColorFormat>(["hexa", "rgba", "hsla", "rgba01", "rgba255", "obj01a", "obj255a"]);

const unit = (n: number) => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0);
const round = (n: number, d = 3) => Math.round(n * 10 ** d) / 10 ** d;
const wrap = (h: number) => ((h % 360) + 360) % 360;
const isNum = (n: unknown): n is number => typeof n === "number";

export const isColorString = (s: string) => {
  const t = s.trim();
  return HEX.test(t) || FN.test(t);
};

export const hasAlphaFormat = (format: ColorFormat) => ALPHA_FORMATS.has(format);

export function detectColorFormat(v: unknown): ColorFormat {
  if (typeof v === "string") {
    const t = v.trim();
    if (HEX.test(t)) return t.length === 5 || t.length === 9 ? "hexa" : "hex";
    const fn = FN.exec(t)?.[1].toLowerCase();
    return (fn as ColorFormat | undefined) ?? "hex";
  }
  if (Array.isArray(v)) {
    const big = v.slice(0, 3).some((c) => c > 1);
    return v.length >= 4 ? (big ? "rgba255" : "rgba01") : big ? "rgb255" : "rgb01";
  }
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    const big = [o.r, o.g, o.b].some((c) => isNum(c) && c > 1);
    return isNum(o.a) ? (big ? "obj255a" : "obj01a") : big ? "obj255" : "obj01";
  }
  return "hex";
}

// Explicit format picks scale directly; omitted format falls back to channel > 1 heuristic.
function fromChannels(r: number, g: number, b: number, a = 1, format?: ColorFormat): ColorRGBA {
  const s = format && /255/.test(format) ? 255 : format && /01/.test(format) ? 1 : r > 1 || g > 1 || b > 1 ? 255 : 1;
  return { r: unit(r / s), g: unit(g / s), b: unit(b / s), a: Number.isFinite(a) ? unit(a > 1 ? a / 255 : a) : 1 };
}

function parseString(s: string): ColorRGBA {
  const t = s.trim();
  if (HEX.test(t)) {
    const [r, g, b, a] = hexToRgba(t);
    return { r, g, b, a };
  }
  const m = FN.exec(t);
  if (!m) return { r: 0, g: 0, b: 0, a: 1 };
  const parts = m[2].split(/[\s,/]+/).filter(Boolean);
  const num = (i: number, full: number) => {
    const p = parts[i];
    if (p === undefined) return NaN;
    const n = parseFloat(p);
    return p.endsWith("%") ? (n / 100) * full : n;
  };
  const a = parts.length > 3 ? num(3, 1) : 1;
  const alpha = Number.isFinite(a) ? unit(a) : 1;
  if (m[1].toLowerCase().startsWith("rgb")) {
    return { r: unit(num(0, 255) / 255), g: unit(num(1, 255) / 255), b: unit(num(2, 255) / 255), a: alpha };
  }
  const h = parseFloat(parts[0] ?? "") * (parts[0]?.endsWith("turn") ? 360 : 1);
  return hslaToRgba({ h: Number.isFinite(h) ? h : 0, s: unit(num(1, 1)), l: unit(num(2, 1)), a: alpha });
}

export function parseColor(v: unknown, format?: ColorFormat): ColorRGBA {
  if (typeof v === "string") return parseString(v);
  if (Array.isArray(v)) return fromChannels(Number(v[0]), Number(v[1]), Number(v[2]), v.length > 3 ? Number(v[3]) : 1, format);
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return fromChannels(Number(o.r), Number(o.g), Number(o.b), isNum(o.a) ? o.a : 1, format);
  }
  return { r: 0, g: 0, b: 0, a: 1 };
}

export function toHex(rgba: ColorRGBA, withAlpha = false): string {
  const h = (n: number) => Math.round(unit(n) * 255).toString(16).padStart(2, "0");
  return `#${h(rgba.r)}${h(rgba.g)}${h(rgba.b)}${withAlpha ? h(rgba.a) : ""}`;
}

export function formatColor(rgba: ColorRGBA, format: ColorFormat): ColorValue {
  const { r, g, b, a } = rgba;
  const r8 = Math.round(unit(r) * 255), g8 = Math.round(unit(g) * 255), b8 = Math.round(unit(b) * 255);
  switch (format) {
    case "hex": return toHex(rgba);
    case "hexa": return toHex(rgba, true);
    case "rgb": return `rgb(${r8}, ${g8}, ${b8})`;
    case "rgba": return `rgba(${r8}, ${g8}, ${b8}, ${round(a)})`;
    case "hsl":
    case "hsla": {
      const c = rgbaToHsla(rgba);
      const hs = `${round(c.h, 1)}, ${round(c.s * 100, 1)}%, ${round(c.l * 100, 1)}%`;
      return format === "hsl" ? `hsl(${hs})` : `hsla(${hs}, ${round(a)})`;
    }
    case "rgb01": return [r, g, b];
    case "rgba01": return [r, g, b, a];
    case "rgb255": return [r8, g8, b8];
    case "rgba255": return [r8, g8, b8, a];
    case "obj01": return { r, g, b };
    case "obj01a": return { r, g, b, a };
    case "obj255": return { r: r8, g: g8, b: b8 };
    case "obj255a": return { r: r8, g: g8, b: b8, a };
  }
}

export function rgbaToHsva({ r, g, b, a }: ColorRGBA) {
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  return { h: hue(r, g, b, max, d), s: max === 0 ? 0 : d / max, v: max, a };
}

export function hsvaToRgba({ h, s, v, a }: { h: number; s: number; v: number; a: number }): ColorRGBA {
  const f = (n: number) => {
    const k = (n + wrap(h) / 60) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return { r: unit(f(5)), g: unit(f(3)), b: unit(f(1)), a: unit(a) };
}

export function rgbaToHsla({ r, g, b, a }: ColorRGBA) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
  return { h: hue(r, g, b, max, d), s: d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1)), l, a };
}

export function hslaToRgba({ h, s, l, a }: { h: number; s: number; l: number; a: number }): ColorRGBA {
  const k = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const m = (n + wrap(h) / 30) % 12;
    return l - k * Math.max(-1, Math.min(m - 3, 9 - m, 1));
  };
  return { r: unit(f(0)), g: unit(f(8)), b: unit(f(4)), a: unit(a) };
}

function hue(r: number, g: number, b: number, max: number, d: number) {
  if (d === 0) return 0;
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return h * 60;
}

export function relativeLuminance({ r, g, b }: ColorRGBA) {
  const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

// 0.179: luminance where contrast vs black equals contrast vs white.
export const isLightColor = (rgba: ColorRGBA) => relativeLuminance(rgba) > 0.179;
