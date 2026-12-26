import type { Uniform } from "hephaestos-core/utils";

// Uniforms: a change shows on the next frame.
export const look = {
  view: 0, depth: 0.13, roughness: 1,
  pomSteps: [24, 64], pomShadowSteps: 32,
  maxSteps: 500, shadowLevel: 2,
  azimuth: 38, elevation: 42, sunlight: 1, sunSize: 0.92, rim: 1, sky: 1,
  exposure: 1.5, saturation: 1.25,
} satisfies Record<string, Uniform>;

// A change bakes the 4K textures again.
export const material = { moss: -0.16, joint: 0.045, wear: 0.12, irregularity: 1, pits: 0.13 };
