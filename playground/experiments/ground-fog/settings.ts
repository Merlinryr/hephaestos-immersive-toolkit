import type { Uniform } from "hephaestos-core/utils";

// Uniforms: a change shows on the next frame. Lengths in metres, rates per second.
export const look = {
  view: 0,
  level: 0.52, density: 0.79, displace: 0.16, warp: 0.49, relief: 0.32, scale: 0.67, drift: 0.12, taps: 6,
  push: 1.62, lift: 3.73, swirl: 18.8, drag: 1.02, reach: 0.9, leveling: 0.5, refill: 0.09,
  sunlight: 0.3, sky: 0.35, lamps: 1, lampSpeed: 0.35,
  azimuth: 215, elevation: 32, exposure: 1.1,
} satisfies Record<string, Uniform>;
