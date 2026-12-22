// dither8: add to sRGB-encoded colour before an 8-bit target; p in pixels
export const hash = /* wgsl */ `
fn hashPcg(v: u32) -> u32 {
  let s = v * 747796405u + 2891336453u;
  let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
fn hashFloat(h: u32) -> f32 {
  return f32(h) / 4294967295.0;
}
fn hash12(p: vec2f) -> f32 {
  let q = bitcast<vec2u>(vec2i(floor(p)));
  return hashFloat(hashPcg(q.x + hashPcg(q.y)));
}
fn hash22(p: vec2f) -> vec2f {
  let q = bitcast<vec2u>(vec2i(floor(p)));
  let h = hashPcg(q.x + hashPcg(q.y));
  return vec2f(hashFloat(h), hashFloat(hashPcg(h)));
}
fn hash13(p: vec3f) -> f32 {
  let q = bitcast<vec3u>(vec3i(floor(p)));
  return hashFloat(hashPcg(q.x + hashPcg(q.y + hashPcg(q.z))));
}
fn dither8(p: vec2f) -> f32 {
  return (hash12(p) - 0.5) / 255.0;
}
`;

// requires `hash`
export const noise = /* wgsl */ `
fn noise2(p: vec2f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2f(1, 0)), u.x),
             mix(hash12(i + vec2f(0, 1)), hash12(i + vec2f(1, 1)), u.x), u.y);
}
fn noise3(p: vec3f) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let a = mix(mix(hash13(i), hash13(i + vec3f(1, 0, 0)), u.x),
              mix(hash13(i + vec3f(0, 1, 0)), hash13(i + vec3f(1, 1, 0)), u.x), u.y);
  let b = mix(mix(hash13(i + vec3f(0, 0, 1)), hash13(i + vec3f(1, 0, 1)), u.x),
              mix(hash13(i + vec3f(0, 1, 1)), hash13(i + vec3f(1, 1, 1)), u.x), u.y);
  return mix(a, b, u.z);
}
fn fbm2(p: vec2f, octaves: u32) -> f32 {
  var s = 0.0;
  var a = 0.5;
  var q = p;
  for (var i = 0u; i < octaves; i++) {
    s += a * noise2(q);
    q = q * 2.0 + 17.0;
    a *= 0.5;
  }
  return s;
}
fn fbm3(p: vec3f, octaves: u32) -> f32 {
  var s = 0.0;
  var a = 0.5;
  var q = p;
  for (var i = 0u; i < octaves; i++) {
    s += a * noise3(q);
    q = q * 2.0 + 17.0;
    a *= 0.5;
  }
  return s;
}
`;

export const srgb = /* wgsl */ `
fn srgbToLinear(c: vec3f) -> vec3f {
  return select(pow((c + 0.055) / 1.055, vec3f(2.4)), c / 12.92, c <= vec3f(0.04045));
}
fn linearToSrgb(c: vec3f) -> vec3f {
  return select(1.055 * pow(c, vec3f(1.0 / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308));
}
`;

export const luminance = /* wgsl */ `
fn luminance709(c: vec3f) -> f32 {
  return dot(c, vec3f(0.2126, 0.7152, 0.0722));
}
`;

export const agx = /* wgsl */ `
fn agxContrast(x: vec3f) -> vec3f {
  let x2 = x * x;
  let x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
}
// in: linear Rec.709, out: linear Rec.709 (apply linearToSrgb after)
fn agxToneMapLinear(rgb: vec3f) -> vec3f {
  let toRec2020 = mat3x3f(0.6274, 0.0691, 0.0164, 0.3293, 0.9195, 0.0880, 0.0433, 0.0113, 0.8956);
  let toRec709 = mat3x3f(1.6605, -0.1246, -0.0182, -0.5876, 1.1329, -0.1006, -0.0728, -0.0083, 1.1187);
  let inset = mat3x3f(
    0.856627153315983, 0.0951212405381588, 0.0482516061458583,
    0.137318972929847, 0.761241990602591, 0.101439036467562,
    0.11189821299995, 0.0767994186031903, 0.811302368396859);
  let outset = mat3x3f(
    1.1271005818144368, -0.11060664309660323, -0.016493938717834573,
    -0.1413297634984383, 1.157823702216272, -0.016493938717834257,
    -0.14132976349843826, -0.11060664309660294, 1.2519364065950405);
  let minEv = -12.47393;
  let maxEv = 4.026069;
  var c = (toRec2020 * rgb) * inset;
  c = clamp((log2(max(c, vec3f(1e-10))) - minEv) / (maxEv - minEv), vec3f(0), vec3f(1));
  c = agxContrast(c) * outset;
  return clamp(toRec709 * pow(max(c, vec3f(0)), vec3f(2.2)), vec3f(0), vec3f(1));
}
`;

export const pbrNeutral = /* wgsl */ `
fn pbrNeutralToneMap(rgb: vec3f) -> vec3f {
  let startCompression = 0.8 - 0.04;
  let desaturation = 0.15;
  let x = min(rgb.r, min(rgb.g, rgb.b));
  let offset = select(0.04, x - 6.25 * x * x, x < 0.08);
  var c = rgb - offset;
  let peak = max(c.r, max(c.g, c.b));
  if (peak < startCompression) { return c; }
  let d = 1.0 - startCompression;
  let newPeak = 1.0 - d * d / (peak + d - startCompression);
  c *= newPeak / peak;
  let g = 1.0 - 1.0 / (desaturation * (peak - newPeak) + 1.0);
  return mix(c, vec3f(newPeak), g);
}
`;

export const ycocg = /* wgsl */ `
fn rgbToYcocg(c: vec3f) -> vec3f {
  return vec3f(0.25 * c.r + 0.5 * c.g + 0.25 * c.b, 0.5 * c.r - 0.5 * c.b, -0.25 * c.r + 0.5 * c.g - 0.25 * c.b);
}
fn ycocgToRgb(c: vec3f) -> vec3f {
  let t = c.x - c.z;
  return vec3f(t + c.y, c.x + c.z, t - c.y);
}
`;

// cocRadius: thin-lens blur radius in image-plane units. diopter: 1 / distance; distances and lens in metres;
// focal: projection focal length in image-plane units.
// discBlur: 10-tap golden-angle disc. radius: in uv; center: color of src at uv.
// shortcut: taps ignore depth, so sharp foreground bleeds into blur; weight taps by their own coc if it shows
export const lens = /* wgsl */ `
fn cocRadius(diopter: f32, focus: f32, fstop: f32, lens: f32, focal: f32) -> f32 {
  return 0.5 * lens * focal * abs(diopter - 1.0 / focus) / (fstop * (1.0 - lens / focus));
}
fn discBlur(src: texture_2d<f32>, lin: sampler, uv: vec2f, radius: vec2f, center: vec3f) -> vec3f {
  var dir = vec2f(0.26, 0.0);
  var sum = center * 0.5;
  for (var i = 0; i < 10; i++) {
    sum += textureSampleLevel(src, lin, uv + dir * sqrt(f32(i) + 0.55) * radius, 0.0).rgb;
    dir = -0.737369 * dir + 0.67549 * vec2f(-dir.y, dir.x);
  }
  return sum / 10.5;
}
`;
