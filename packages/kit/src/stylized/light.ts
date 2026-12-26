type Vec3 = readonly [number, number, number];

// skyLight: ambient from a sky and a ground color. wrapLight: diffuse that goes past the shadow edge.
// leafLight: sun that shines through thin leaves and cloth; v points to the eye, l to the sun.
// rampLight: color for a light level 0..1, from createRamp.
export const stylizedLight = /* wgsl */ `
fn skyLight(n: vec3f, sky: vec3f, ground: vec3f) -> vec3f { return mix(ground, sky, 0.5 + 0.5 * n.y); }
fn wrapLight(ndl: f32, wrap: f32) -> f32 { return saturate((ndl + wrap) / (1.0 + wrap)); }
fn leafLight(v: vec3f, l: vec3f) -> f32 { return pow(saturate(0.5 - 0.5 * dot(v, l)), 3.0); }
fn rampLight(ramp: texture_2d<f32>, lin: sampler, level: f32) -> vec3f {
  return textureSampleLevel(ramp, lin, vec2f((saturate(level) * 255.0 + 0.5) / 256.0, 0.5), 0.0).rgb;
}
`;

export type RampStop = readonly [level: number, srgb: Vec3];

// stops: ascending levels 0..1. soft: blend width between two stops, 0 (cel bands) to 1 (gradient)
export function rampPixels(stops: readonly RampStop[], soft = 1) {
  const pixels = new Uint8Array(256 * 4).fill(255);
  for (let x = 0; x < 256; x++) {
    const level = x / 255;
    const i = Math.max(0, stops.filter(([at]) => at <= level).length - 1);
    const [at, from] = stops[i];
    const [next, to] = stops[i + 1] ?? stops[i];
    const start = next - (next - at) * soft;
    const t = next > start ? Math.max(0, (level - start) / (next - start)) : 0;
    pixels.set(from.map((c, k) => Math.round(255 * (c + (to[k] - c) * t))), x * 4);
  }
  return pixels;
}

export function createRamp(device: GPUDevice, stops: readonly RampStop[], soft = 1) {
  const texture = device.createTexture({ size: [256, 1], format: "rgba8unorm-srgb", usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
  device.queue.writeTexture({ texture }, rampPixels(stops, soft), { bytesPerRow: 1024 }, [256, 1]);
  return { view: texture.createView(), destroy: () => texture.destroy() };
}
