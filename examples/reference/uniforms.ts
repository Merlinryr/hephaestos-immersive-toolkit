import type { BinMesh } from "@hephaestos/kit/assets/mesh";
import { fit, forge, type Placement } from "./process.ts";

export type Pose = { t: number; place: Placement; yaw: number; pitch: number; temper?: number };
export type Drive = (dt: number, time: number) => Pose;
export type Look = { turns: number; emission: number };

export const NAMES = [
  "cx", "cy", "size", "aspect", "cyaw", "syaw", "cpitch", "spitch",
  "twist", "bend", "celsius", "polish", "film", "night", "emission", "pad",
  "minx", "miny", "minz", "maxx", "maxy", "maxz",
] as const;
export type Values = Record<(typeof NAMES)[number], number>;

// one source for both the WebGPU and the WebGL2 tier
export function values({ t, place, yaw, pitch, temper }: Pose, aspect: number, { min, max }: Pick<BinMesh, "min" | "max">, look: Look): Values {
  const bar = forge(t, temper);
  return {
    cx: place.cx, cy: place.cy, size: fit(place, bar.bend, aspect), aspect,
    cyaw: Math.cos(yaw), syaw: Math.sin(yaw), cpitch: Math.cos(pitch), spitch: Math.sin(pitch),
    twist: bar.twist * look.turns * 2 * Math.PI, bend: bar.bend, celsius: bar.celsius,
    polish: bar.polish, film: bar.film, night: bar.night, emission: look.emission, pad: 0,
    minx: min[0], miny: min[1], minz: min[2], maxx: max[0], maxy: max[1], maxz: max[2],
  };
}
