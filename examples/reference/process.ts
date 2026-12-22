import { clamp } from "@hephaestos/kit/input";
import type { View } from "@hephaestos/kit/dom";

export const CHAPTERS = 6;
export const START = 0.5;
export const END = 5.95;

export type Placement = Pick<View, "cx" | "cy" | "w" | "h">;
export type Bar = { celsius: number; twist: number; bend: number; polish: number; film: number; night: number };

const ramp = (t: number, a: number, b: number) => {
  const x = clamp((t - a) / (b - a), 0, 1);
  return x * x * (3 - 2 * x);
};
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

// oxide thickness in nm by tempering heat; the steps match straw, purple and blue
const FILM = [[195, 0], [220, 46], [280, 56], [300, 66], [330, 78]];
export function oxide(celsius: number) {
  const i = FILM.findIndex(([c]) => celsius < c);
  if (i === 0) return 0;
  if (i < 0) return FILM[FILM.length - 1][1];
  const [[c0, d0], [c1, d1]] = [FILM[i - 1], FILM[i]];
  return mix(d0, d1, (celsius - c0) / (c1 - c0));
}

// t is the chapter position: 0 cold, 1 heat, 2 twist, 3 bend, 4 quench, 5 temper
export function forge(t: number, temper?: number): Bar {
  const hot = mix(20, 1200, ramp(t, 1, 1.8)) - 220 * ramp(t, 2.3, 3.9);
  const tempering = temper ?? mix(20, 300, ramp(t, 5.05, 5.65));
  const celsius = t < 5 ? mix(hot, 20, ramp(t, 4.02, 4.22)) : tempering;
  return {
    celsius,
    twist: ramp(t, 2.1, 2.8),
    bend: ramp(t, 3.1, 3.85),
    polish: ramp(t, 4.4, 4.85),
    film: t < 5 ? 0 : oxide(tempering),
    night: ramp(t, 0.95, 1.2) * (1 - ramp(t, 4.18, 4.32)),
  };
}

const GLOW: [number, string][] = [[1050, "Yellow"], [900, "Orange"], [700, "Cherry red"], [500, "Dull red"]];
const TEMPER: [number, string][] = [[290, "Blue"], [265, "Purple"], [210, "Straw"]];
export const colorName = ({ celsius, polish }: Bar) =>
  [...GLOW, ...(polish > 0.5 ? TEMPER : [])].find(([min]) => celsius >= min)?.[1] ?? (polish > 0.5 ? "Bright steel" : "Grey");

// scale that fits the bar, then the ring, in its slot (NDC height units)
export const fit = (p: Placement, bend: number, aspect: number) =>
  Math.min((p.w * aspect) / mix(2.3, 0.9, bend), p.h / mix(0.2, 0.86, bend));
