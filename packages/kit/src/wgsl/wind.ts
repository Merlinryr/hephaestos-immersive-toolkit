// Travel wraps here with no jump: every layer below moves a whole number of 256-unit noise tiles.
export const WIND_PERIOD = 4096;

// Requires `noiseTexture`. p: ground position. dir: unit wind direction.
// travel: dir * speed * dt, added up on the CPU and wrapped at WIND_PERIOD, so a speed change does not jump.
// windGust: sway vector, about -0.6 to 1.1 along the wind. windClouds: sunlight through drifting clouds, 0 shade to 1 clear.
export const wind = /* wgsl */ `
fn windGust(tex: texture_2d<f32>, tile: sampler, p: vec2f, travel: vec2f, dir: vec2f) -> vec2f {
  let slow = noiseTex2(tex, tile, (p - travel) * 0.25).rg;
  let fast = noiseTex2(tex, tile, p - travel * 1.5).ba;
  let g = (slow - vec2f(0.35, 0.5)) * 1.3 + (fast - 0.5) * 0.35;
  return dir * g.x + vec2f(-dir.y, dir.x) * g.y;
}
fn windClouds(tex: texture_2d<f32>, tile: sampler, p: vec2f, travel: vec2f) -> f32 {
  let q = p - travel;
  let n = noiseTex2(tex, tile, q * 0.0625).r * 0.65 + noiseTex2(tex, tile, q * 0.1875).g * 0.35;
  return smoothstep(0.26, 0.46, n);
}
`;
