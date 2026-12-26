import type { Pass } from "./types.ts";

type Vec3 = readonly [number, number, number];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// ortho light viewProj (column-major, z in [0, 1]) covering a sphere; the light-space origin snaps to whole texels so shadows don't shimmer
export function snapOrthoLightMatrix(dir: Vec3, center: Vec3, radius: number, size: number) {
  const f = norm(dir);
  const r = norm(cross(f, Math.abs(f[1]) > 0.99 ? [1, 0, 0] : [0, 1, 0]));
  const u = cross(r, f);
  const texel = (2 * radius) / size;
  const cx = Math.round(dot(r, center) / texel) * texel;
  const cy = Math.round(dot(u, center) / texel) * texel;
  const s = 1 / radius;
  const z = 1 / (3 * radius);
  return new Float32Array([
    r[0] * s, u[0] * s, f[0] * z, 0,
    r[1] * s, u[1] * s, f[1] * z, 0,
    r[2] * s, u[2] * s, f[2] * z, 0,
    -cx * s, -cy * s, (2 * radius - dot(f, center)) * z, 1,
  ]);
}

// requires `hash`. map: depth32float, cmp: comparison sampler (compare "less")
export const shadowPcf = /* wgsl */ `
fn vogelDisk(i: u32, n: u32, phi: f32) -> vec2f {
  let th = f32(i) * 2.39996323 + phi;
  return sqrt((f32(i) + 0.5) / f32(n)) * vec2f(cos(th), sin(th));
}
// slope-scaled normal offset in world units, then light clip -> (uv, depth)
fn shadowProject(lightVP: mat4x4f, p: vec3f, n: vec3f, l: vec3f, texelWorld: f32) -> vec3f {
  let ndl = clamp(dot(n, l), 0.0, 1.0);
  let slope = min(sqrt(max(1.0 - ndl * ndl, 0.0)) / max(ndl, 0.05), 8.0);
  let c = lightVP * vec4f(p + n * texelWorld * (0.5 + slope), 1.0);
  let q = c.xyz / select(c.w, 1e-6, abs(c.w) < 1e-6);
  return vec3f(q.xy * vec2f(0.5, -0.5) + 0.5, q.z);
}
// Shadows end softly at the border of the map
fn shadowFade(c: vec3f, s: f32) -> f32 {
  let edge = min(min(c.x, 1.0 - c.x), min(c.y, 1.0 - c.y));
  return mix(1.0, s, smoothstep(0.0, 0.04, edge) * step(c.z, 1.0));
}
fn shadowFilter(map: texture_depth_2d, cmp: sampler_comparison, c: vec3f, radiusTexels: f32, pixel: vec2f) -> f32 {
  let texel = 1.0 / vec2f(textureDimensions(map));
  let phi = hash12(pixel) * 6.2831853;
  var s = 0.0;
  for (var i = 0u; i < 16u; i++) {
    s += textureSampleCompareLevel(map, cmp, c.xy + vogelDisk(i, 16u, phi) * radiusTexels * texel, c.z);
  }
  return shadowFade(c, s / 16.0);
}
fn shadowPcf(map: texture_depth_2d, cmp: sampler_comparison, lightVP: mat4x4f, p: vec3f, n: vec3f, l: vec3f, texelWorld: f32, radiusTexels: f32, pixel: vec2f) -> f32 {
  return shadowFilter(map, cmp, shadowProject(lightVP, p, n, l, texelWorld), radiusTexels, pixel);
}
`;

// requires `hash`, `shadowPcf`. pt: non-filtering sampler. lightSize: penumbra texels per unit of light-space depth gap
export const shadowPcss = /* wgsl */ `
fn shadowPcss(map: texture_depth_2d, cmp: sampler_comparison, pt: sampler, lightVP: mat4x4f, p: vec3f, n: vec3f, l: vec3f, texelWorld: f32, lightSize: f32, pixel: vec2f) -> f32 {
  let c = shadowProject(lightVP, p, n, l, texelWorld);
  let texel = 1.0 / vec2f(textureDimensions(map));
  let phi = hash12(pixel + 17.0) * 6.2831853;
  var sum = 0.0;
  var count = 0.0;
  for (var i = 0u; i < 16u; i++) {
    let d = textureSampleLevel(map, pt, c.xy + vogelDisk(i, 16u, phi) * 24.0 * texel, 0u);
    if (d < c.z) { sum += d; count += 1.0; }
  }
  if (count < 0.5) { return 1.0; }
  let penumbra = clamp((c.z - sum / count) * lightSize, 1.0, 32.0);
  // Full shade: every search tap hit, and the filter disc is inside the search disc
  if (count > 15.5 && penumbra <= 24.0) { return shadowFade(c, 0.0); }
  return shadowFilter(map, cmp, c, penumbra, pixel);
}
`;

export type Casters = (pass: GPURenderPassEncoder) => void;
export interface ShadowMapOptions { size?: number }
export interface ShadowMap extends Pass<Casters, GPUTextureView | undefined> {
  readonly view: GPUTextureView;
  readonly size: number;
  readonly format: GPUTextureFormat;
  readonly compareSampler: GPUSampler;
  readonly depthSampler: GPUSampler;
}

export function createShadowMap(device: GPUDevice, { size = 2048 }: ShadowMapOptions = {}): ShadowMap {
  const format = "depth32float";
  const compareSampler = device.createSampler({ compare: "less", magFilter: "linear", minFilter: "linear" });
  const depthSampler = device.createSampler();
  let texture!: GPUTexture;
  let view!: GPUTextureView;
  let current = 0;
  const make = (w: number, h: number) => {
    texture?.destroy();
    texture = device.createTexture({ size: [w, h], format, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
    view = texture.createView();
    current = w;
  };
  make(size, size);
  return {
    format, compareSampler, depthSampler,
    get view() { return view; },
    get size() { return current; },
    resize: make,
    encode(encoder, drawCasters) {
      const pass = encoder.beginRenderPass({
        colorAttachments: [],
        depthStencilAttachment: { view, depthClearValue: 1, depthLoadOp: "clear", depthStoreOp: "store" },
      });
      drawCasters(pass);
      pass.end();
    },
    destroy() { texture.destroy(); },
  };
}
