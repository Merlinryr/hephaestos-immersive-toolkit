@group(0) @binding(3) var clouds: texture_2d<f32>;
@group(0) @binding(4) var canopy: texture_2d<f32>;
@group(0) @binding(5) var linear: sampler;
@group(0) @binding(6) var wood: texture_2d<f32>;
@group(0) @binding(7) var foliage: texture_2d<f32>;

fn land(xz: vec2f) -> f32 {
  let d = xz - oak.xz;
  return 0.32 * exp(-dot(d, d) * 0.007)
    + 0.06 * sin(xz.x * 0.57 + xz.y * 0.17) + 0.08 * sin(xz.y * 0.78 + xz.x * 0.16);
}
fn shade(xz: vec2f) -> f32 {
  let v = xz - oak.xz;
  let slope = vec2f(v.x + v.y * 0.17, v.y);
  let canopyShadow = exp(-dot(slope * slope, vec2f(0.035, 0.009)) - v.y * 0.078);
  return 1.0 - 0.72 * saturate(canopyShadow) - 0.21 * exp(-dot(v, v) * 0.12);
}

fn air(xz: vec2f) -> vec2f {
  let n = randomField(xz * vec2f(0.31, 0.46) - u.wind * vec2f(0.97, 0.24));
  let phase = dot(xz, vec2f(1.39, 0.91)) - u.wind * 3.74 + 3.8 * n.y;
  let front = smoothstep(0.28, 1.0, sin(phase)) * (0.32 + 0.68 * n.z) * u.gusts;
  return vec2f(n.x * 0.89 + 0.48 * front, front);
}
fn beamAt(xz: vec2f, crest: f32) -> f32 {
  let path = xz.x / xz.y + 0.16;
  return shade(xz) * (0.37 + 1.87 * exp(-path * path * 29.0)) * (1.0 + crest * 0.32);
}

struct Background {
  @location(0) color: vec4f,
  @builtin(frag_depth) distance: f32,
}
@fragment fn background(v: VsOut) -> Background {
  let p = rayPlane(0.5 + (v.uv - 0.5) * overscan);
  var c = textureSampleLevel(clouds, linear, screenUV(p, skyFrame), 0.0).rgb;
  var depth = 0.0;
  let y = horizon - p.y;
  if (y > -0.02) {
    var z = focal * (eye - 0.39) / max(y, 0.009);
    let xz = vec2f(p.x / focal, 1.0) * z + u.shift;
    let cover = randomField(xz * 0.15);
    let slope = randomField(xz * 0.026);
    let moss = mix(vec3f(0.041, 0.071, 0.037), vec3f(0.25, 0.237, 0.081), cover.z * slope.x);
    let distance = 1.0 - exp(-z * 0.006 * u.haze);
    let ground = moss * shade(xz) * (0.66 + 0.37 * cover.x);
    let haze = mix(vec3f(0.24, 0.307, 0.282), vec3f(0.64, 0.676, 0.46), slope.y * distance);
    let edge = 0.006 + 0.007 * sin(8.5 * p.x) + 0.002 * randomField(vec2f(45.0 * p.x, 33)).r;
    c = mix(c, mix(ground, haze, distance * distance), smoothstep(edge, edge + 0.006, y));
    depth = min(1.0 / z, 0.012);
  }
  let q = p + u.shift * (focal / oak.z);
  let uv = screenUV(q, treeFrame);
  if (all(uv > vec2f(0)) && all(uv < vec2f(1))) {
    let reach = (q - vec2f(0, horizon)) * (oak.z / focal) + vec2f(-oak.x, eye - oak.y);
    let gust = air(vec2f(oak.x + reach.x, oak.z - reach.y * 0.6));
    let limber = smoothstep(2.0, 7.5, length(reach)) * u.sway;
    let bough = vec2f(0.17, -0.05) * (gust.x - 0.45) * limber;
    let flutter = randomField(reach * 3.4 - u.wind * vec2f(3.1, -1.3)).xz - 0.5;
    let quiver = flutter * (0.07 + 0.13 * gust.y) * u.sway;
    let scale = focal / oak.z / treeFrame.zw;
    let limbs = textureSampleLevel(wood, linear, uv - bough * scale, 0.0);
    let leafUV = uv - (bough + quiver) * scale;
    let behind = textureSampleLevel(foliage, linear, leafUV, 0.0);
    let leaves = textureSampleLevel(canopy, linear, leafUV, 0.0);
    let glint = 2.0 * max(0.2, 1.0 + (flutter.x + flutter.y) * (0.35 + 0.9 * gust.y) * u.sway);
    c = c * (1.0 - behind.a) + behind.rgb * glint;
    c = c * (1.0 - limbs.a) + limbs.rgb * 2.0;
    c = c * (1.0 - leaves.a) + leaves.rgb * glint;
    depth = mix(depth, 1.0 / oak.z, max(limbs.a, behind.a));
  }
  return Background(vec4f(c, 1.0), depth);
}

struct Blade {
  @builtin(position) pos: vec4f,
  @location(0) color: vec3f,
  @location(1) detail: vec4f,
}
override bladeCount: f32;

@vertex fn blade(@builtin(vertex_index) vertex: u32, @builtin(instance_index) index: u32) -> Blade {
  let a = hashPcg(index);
  let b = hashPcg(a);
  let r = vec4f(vec4u(a & 65535u, a >> 16u, b & 65535u, b >> 16u)) / 65535.0;
  let k = f32(index) / bladeCount;
  let z = 2.15 + k * (10.4 + 63.0 * k);
  let x = (r.x - 0.5) * z * (u.frame.x * overscan + 0.17) / focal;
  let xz = vec2f(x, z);
  let tuft = randomField(xz * 0.87);
  let clump = randomField(xz * 3.18);
  let gust = air(xz);
  let wave = gust.x + 0.22 * sin(x * 2.3 + z - u.wind * 5.2 + tuft.z * 3.0);
  let seed = r.w > 0.982 && k <= 0.41;
  let height = (0.25 + 0.34 * tuft.x + 0.17 * clump.b) * (0.56 + r.y * 0.69) * select(1.0, 1.33, seed) * u.grassHeight;
  let step = f32(vertex >> 1u);
  let segments = select(4.0, 2.0, k > 0.41);
  let t = select(min(1.0, step / segments), 0.81 + 0.095 * (step - 3.0), seed && step >= 3.0 && k <= 0.41);
  let side = select(-1.0, 1.0, (vertex & 1u) == 1u);
  let base = (r.z - 0.5) * 0.93 + 0.45 * (clump.x - 0.48);
  let flicker = sin(u.wind * (5.7 + 4.0 * r.x) + r.y * 64.0) * 0.066;
  let bend = ((r.y - 0.36) * 0.6 + (r.z - 0.5) * 0.52 + (wave * 0.92 + flicker) * u.sway) * select(1.0, 0.6, seed);
  let angle = bend * t;
  let center = base + angle;
  let direction = center + angle;
  let arc = 1.0 - angle * angle * (0.16667 - 0.00833 * angle * angle);
  let stem = height * (t * arc) * vec2f(sin(center), cos(center));
  let pixel = z * abs(u.frame.y) / (focal * u.size.y);
  let halfWidth = (0.0014 + 0.0044 * r.w) * (1.0 - t*t) * (0.69 + 0.48 * clump.x) * u.grassWidth;
  var w = max(halfWidth, pixel * 0.84 * (1.0 - t));
  if (seed) {
    w = select(max(0.001, 0.36 * pixel), 0.0045 + 0.005 * tuft.a + 0.72 * pixel, step == 4.0);
  }
  let edge = stem + vec2f(cos(direction), -sin(direction)) * side * w;
  let world = vec3f(x + edge.x, land(xz) + edge.y, z);
  let uv = (projectUV(world) - 0.5) / overscan;
  let gold = saturate(0.65 * tuft.y + 0.38 * r.z + 0.31 * clump.z - 0.22);
  let pigment = mix(vec3f(0.024, 0.061, 0.028), vec3f(0.218, 0.171, 0.06), gold * gold);
  let sky = vec3f(0.21, 0.32, 0.39);
  let glint = pow(saturate(1.0 - abs(direction - 0.32) * 0.79), 24.0);
  let sunlit = beamAt(xz, gust.y) * (0.12 + 0.67 * tuft.b + 0.69 * wave);
  let direct = vec3f(1.92, 1.54, 0.96) * sunlit * u.sunlight;
  let contact = smoothstep(-0.15, 0.84, t + (r.y - 0.5) * 0.26);
  let shadeBlade = (0.09 + 0.91 * contact) * (0.24 + 0.87 * r.y);
  var c = pigment * (sky + direct) * shadeBlade;
  c += direct * (0.006 + 0.62 * glint * r.w * r.w) * t * t;
  if (seed) { c = mix(c, (direct * vec3f(0.33, 0.23, 0.12) + sky * 0.16) * (0.38 + tuft.y), smoothstep(0.8, 1.0, t)); }
  c = mix(c, vec3f(0.33, 0.43, 0.437), 1.0 - exp(-z * z * 0.000098 * u.haze));
  return Blade(vec4f(uv * vec2f(2, -2), 1.0 / z, 1), c, vec4f(side, t, r.y, select(0.0, 1.0 + r.z, seed)));
}

@fragment fn grass(v: Blade) -> @location(0) vec4f {
  let x = v.detail.x;
  let t = v.detail.y;
  var vein = 0.83 + 0.21 * x + 0.19 * abs(x) + 0.088 * exp(-x*x*80.0);
  if (v.detail.w > 0.0) {
    let vtip = saturate((t - 0.818) * 5.49);
    let husk = sin(vtip * 75.0 + v.detail.w * 10.0 - x * 2.4);
    let awn = 0.8 + 0.2 * husk;
    vein = awn * (0.49 + 0.92 * x*x + 0.46 * vtip);
  }
  return vec4f(v.color * vein, v.detail.z);
}
