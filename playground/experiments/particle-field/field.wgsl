@group(0) @binding(0) var<uniform> u: Scene;
@group(0) @binding(1) var<storage, read> earth: array<vec4f>;
@group(0) @binding(2) var flow: texture_3d<f32>;
@group(0) @binding(3) var linear: sampler;
@group(0) @binding(4) var<storage, read_write> grains: array<Grain>;

fn random(i: u32) -> f32 {
  return hashFloat(hashPcg(i));
}

fn turn(p: vec2f, a: f32) -> vec2f {
  let c = cos(a);
  let s = sin(a);
  return vec2f(c * p.x - s * p.y, s * p.x + c * p.y);
}

fn curl(p: vec3f) -> vec3f {
  return sin(p.zxy) + cos(p.yzx);
}

fn gather(p: vec3f, globe: vec3f, uv: vec2f, k: f32, radius: f32) -> vec3f {
  if (k <= 0.0) { return p; }
  if (k >= 1.0) { return globe; }
  let path = uv.y * 6.0;
  let ring = floor(path);
  let a = uv.x * 5.7 + 2.4 * ring - 2.5 * k + u.time * 0.27;
  let h = (ring - 2.5) * 0.32 + 0.13 * sin(a * 2.0 + ring);
  let r = sqrt(1.45 - h*h) + 0.19 * cos(3.0 * a + ring * 0.4);
  let xz = vec2f(cos(a), sin(a)) * (r + 0.12 * (fract(path) - 0.5));
  let strand = vec3f(turn(vec2f(xz.x, h + 0.2 * xz.y), 0.49), xz.y);
  let eddy = strand * (radius * 0.9) + 0.061 * curl(p * 4.0 + u.time * 0.36);
  return mix(mix(p, globe, k), eddy, 4.0 * k * (1.0 - k));
}

fn drift(uv: vec2f, scatter: f32, aspect: f32, t: f32) -> vec3f {
  let z = (uv.y - 0.5) * 4.25;
  let x = (uv.x * 2.0 - 1.0) * (aspect + 0.37) * (1.0 - 0.13 * z);
  let a = curl(vec3f(x * 1.85, scatter, z * 1.45) + t * vec3f(0.35, -0.46, 0.28));
  let b = curl(vec3f(x, scatter, z) * 3.8 + a * 1.3 + t * vec3f(-0.49, 0.51, 0.35));
  let c = curl(vec3f(x, scatter, z) * 8.5 + b + t * vec3f(0.55, -0.77, -0.58));
  let v = a * 0.112 + b * 0.065 + c * 0.024;
  return vec3f(x + v.x, scatter + v.y - z * 0.265 - 0.025, z + v.z);
}

@compute @workgroup_size(128)
fn evolve(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  let aspect = u.size.x / u.size.y;
  let t = u.time;
  let r = vec4f(random(i + 17u), random(i + 977831u), random(i + 246989u), random(i + 66991u));
  let s = vec3f(random(i + 590023u), random(i + 830007u), random(i + 328711u));
  let grid = i < latticeSize;
  let dust = i >= arrayLength(&grains) * 7u / 8u;
  let home = select(r.xy, vec2f(f32(i % columns) / f32(columns - 1u), f32(i / columns) / f32(rowsOfLights)), grid);
  var uv = home;
  let filament = i >= arrayLength(&grains) * 5u / 9u && !dust;
  if (filament) {
    let band = floor(r.y * 9.0);
    uv.y = 0.24 + band * 0.064 + (s.x - 0.5) * 0.06 + 0.095 * sin(uv.x * 7.0 + band + t * 0.4);
  }
  let thickness = select(0.036 + 0.32 * s.x * s.x, 1.75, dust);
  let scatter = select((r.z - 0.5) * thickness, -0.072, grid);
  var p = drift(uv, scatter, aspect, t);
  if (filament) {
    p.y += 0.095 * sin(floor(r.y * 9.0) * 5.0 + p.x * 2.4 + t * 0.58);
  }
  if (!grid) {
    let driftPhase = r.wzy * 6.2831853 + vec3f(0.8, -0.91, 0.66) * t;
    p += curl(p * 4.7 + driftPhase) * select(0.014, 0.092, dust);
  }

  let seed = earth[i];
  let spin = turn(seed.xz, u.yaw);
  let tilt = turn(vec2f(seed.y, spin.y), u.pitch);
  let n = vec3f(spin.x, tilt);
  let radius = globeRadius(aspect);
  let globe = n * radius;
  let stagger = 0.09 * s.x + 0.10 * uv.x + 0.08 * uv.y;
  let k = smoothstep(stagger, stagger + 0.73, u.phase);
  var world = gather(p, globe, home, k, radius);

  let at = (world + grains[i].offset.xyz) / (vec3f(textureDimensions(flow)) * voxel) + 0.5;
  let kick = textureSampleLevel(flow, linear, at, 0.0).xyz * voxel;
  let response = 1.0 - k;
  let offset = (grains[i].offset.xyz + kick * (u.dt * response)) * exp(-2.7 * u.dt);
  world += offset;
  let zoom = lens / (lens - world.z);
  let center = world.xy * zoom / vec2f(aspect, 1.0);
  let limb = n.z - radius / lens;
  let facing = mix(1.0, smoothstep(-0.025, 0.04, limb), smoothstep(0.46, 0.98, k));
  if (facing == 0.0 || any(abs(center) > vec2f(1.16))) {
    grains[i] = Grain(vec4f(offset, 0.0), vec4f(-2, -2, 0, 0), vec4f(0));
    return;
  }

  let angle = s.y * 6.2831853;
  let wave = curl(p * 2.9 + vec3f(0.0, t * 0.28, 1.9));
  let reflection = studio(normalize(vec3f(cos(angle), sin(angle), 1.8 * r.w - 0.9) + wave * 0.34), 0.22);
  let grain = pow(s.z, 4.0);
  let star = pow(s.z, 144.0);
  let shine = 0.64 + 0.25 * reflection.r;
  let sparkle = 0.66 + 0.34 * sin(38.0 * r.x + 3.0 * t + 2.8 * wave.x);
  let vein = fbm3(p * 2.6 + 13.0, 3);
  let shade = smoothstep(0.2, 0.76, vein);
  let impact = min(length(offset) * 2.0 / response, 1.0);
  let depth = smoothstep(-1.32, 0.66, p.z + 0.51 * wave.z);
  let sun = dot(n, normalize(vec3f(-0.82, 0.45, 0.33)));
  let land = smoothstep(-0.22, 0.82, sun + 0.14 * wave.y);
  let temperature = mix(depth, land, k) + 0.28 * (r.w - 0.5);
  let color = mix(u.cool, u.warm, smoothstep(0.37, 0.58, temperature));
  let glint = smoothstep(0.49, 1.14, sparkle * (grain + 0.45 * r.w) * shine);
  let highlight = 0.06 + 0.31 * grain + 0.49 * glint + 0.66 * pow(s.y, 5.0) + impact * 0.35;
  let tint = srgbToLinear(mix(color, u.light, saturate(highlight)));
  let energy = (0.29 + 1.36 * grain + 2.5 * star + 1.7 * glint) * (0.095 + r.w * r.w) * shine;
  let fade = 1.0 - smoothstep(0.64, 1.58, abs(p.z));
  let field = select(energy * (0.145 + 4.6 * shade * shade), (0.18 + shade * 1.45) * u.lattice, grid) * (0.024 + 0.976 * fade);
  let earthLight = (0.24 + 1.05 * land) * (0.135 + 1.35 * seed.w) * (0.12 + 0.88 * saturate(limb * 2.35));
  let intensity = mix(field, (energy + 0.23) * earthLight, k) * (1.0 + impact);
  let radiance = tint * intensity * facing;

  let scale = u.size.y / 1080.0 * mix(sqrt(clamp((aspect + 0.37) / 1.91, 0.46, 1.1)), min(aspect, 1.0), k);
  let base = select(0.46 + 0.78 * grain + 1.84 * star, 0.68, grid);
  let inFocus = mix(base, 0.54 + 0.57 * grain + 0.52 * star, k) * zoom;
  let focus = u.focus + k * radius * 0.72;
  let dist = abs(world.z - focus);
  let coc = dist * zoom * u.aperture * mix(1.42 + 4.8 * smoothstep(0.14, 1.2, dist), 2.15, k);
  let blur = min(coc * select(1.0, 0.5, grid), 2.48 + 4.0 * grain + 12.0 * star);
  let size = sqrt(inFocus * inFocus + blur * blur);
  let px = max(0.68, size * scale);
  let weight = min(1.0, inFocus * scale / px);
  grains[i] = Grain(vec4f(offset, 0.0), vec4f(center, px, blur / size), vec4f(radiance * weight * weight, r.w));
}
