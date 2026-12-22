struct Blossom {
  @builtin(position) pos: vec4f,
  @location(0) albedo: vec3f,
  @location(1) detail: vec4f,
  @location(2) normal: vec3f,
  @location(3) world: vec3f,
  @location(4) @interpolate(flat) beam: f32,
}
struct Arch { p: vec2f, r: vec2f }

// Bends the span root..tip of the y axis into a circular arc. Beyond the tip the shape stays rigid.
fn arch(p: vec2f, root: f32, tip: f32, turn: f32) -> Arch {
  let s = clamp(p.y - root, 0.0, tip - root);
  let a = 0.5 * turn * s / (tip - root);
  let r = vec2f(cos(2.0 * a), -sin(2.0 * a));
  let chord = s * (1.0 - a * a / 6.0) * vec2f(sin(a), cos(a));
  return Arch(vec2f(0, root) + chord + rotate(vec2f(p.x, p.y - root - s), r), r);
}

@vertex fn flower(
  @location(0) position: vec4f, @location(1) normal: vec4f, @location(2) uv: vec2f,
  @location(3) plant: vec4f, @builtin(instance_index) index: u32,
) -> Blossom {
  let local = unpackBinPosition(position, binMin, binMax);
  let seed = hash22(vec2f(f32(index), 183.0));
  let xz = plant.xy;
  let gust = air(xz);
  let yaw = fract(plant.w) * 5.84 - 2.92;
  let r = vec2f(cos(yaw), sin(yaw));
  let pivot = vec3f(0, 0.72, 0);
  let sized = (local - pivot) * mix(1.0, u.flowerSize, smoothstep(0.56, 0.71, local.y)) + pivot;
  let tilt = -select(1.0, 0.21, plant.w >= 1.0) * (0.18 + 0.95 * seed.x + 0.084 * sin(u.wind * 2.84 + yaw) * u.sway);
  let neck = arch(sized.zy, 0.46, pivot.y, tilt);
  let turned = rotate(vec2f(sized.x, neck.p.x), r);
  let lean = (seed.y - 0.5) * 1.1 + (0.78 * gust.x + 0.45 * gust.y) * u.sway;
  let stem = arch(vec2f(turned.x, neck.p.y), 0.12, 0.86, lean);
  let n1 = rotate(normal.zy, neck.r);
  let n2 = rotate(vec2f(normal.x, n1.x), r);
  let n = vec3f(rotate(vec2f(n2.x, n1.y), stem.r), n2.y);
  let pigment = u32(round(uv.x * 255.0));
  let pixel = xz.y * abs(u.frame.y) / (focal * u.size.y);
  let world = vec3f(xz.x, land(xz), xz.y) + vec3f(stem.p, turned.y) * plant.z + n * select(0.0, 0.25 * pixel, pigment == 0u);
  let screen = (projectUV(world) - 0.5) / overscan;
  let tint = vec3f(1.0, 0.81 + 0.25 * fract(plant.w), 0.65 + 0.59 * seed.y);
  let contact = 0.12 + 0.88 * smoothstep(0.16, 0.77, local.y);
  let albedo = srgbToLinear(pigments[pigment]) * mix(0.59, 1.19, seed.x) * tint * uv.y * contact;
  let thin = select(select(0.45, 1.0, pigment < 2u), 2.0, pigment >= 5u);
  return Blossom(vec4f(screen * vec2f(2,-2), 1.0 / world.z, 1), albedo, vec4f(local.xz, thin, contact * uv.y),
    n, world, beamAt(xz, gust.y));
}

@fragment fn floret(v: Blossom, @builtin(front_facing) front: bool) -> @location(0) vec4f {
  let n = normalize(v.normal) * select(1.0, -1.0, front);
  let view = normalize(vec3f(0, eye, 0) - v.world);
  let veins = sin(atan2(v.detail.y, v.detail.x) * 47.0 + 26.0 * length(v.detail.xy));
  let albedo = v.albedo * (1.0 + saturate(v.detail.z - 1.0) * 0.062 * veins);
  let beam = v.beam * vec3f(2.1, 1.65, 1.05) * u.sunlight;
  let facing = dot(n, light);
  // The sun is behind the field: thin petals and leaves glow with the light that passes through them.
  let through = saturate(-facing) * saturate(-facing) * saturate(v.detail.z);
  let ambient = mix(vec3f(0.1, 0.12, 0.07), vec3f(0.42, 0.53, 0.62), 0.5 + 0.5 * n.y);
  var color = albedo * (ambient + beam * (0.06 + saturate(facing) + through));
  color += beam * pow(saturate(dot(n, normalize(light + view))), 22.0) * 0.16 * v.detail.w;
  color = mix(color, vec3f(0.33, 0.43, 0.437), 1.0 - exp(-v.world.z * v.world.z * 0.000098 * u.haze));
  return vec4f(color, 1);
}
