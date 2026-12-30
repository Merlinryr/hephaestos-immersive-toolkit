@group(1) @binding(0) var shadowMap: texture_depth_2d;
@group(1) @binding(1) var compare: sampler_comparison;
@group(1) @binding(2) var surface: texture_2d<f32>;
@group(1) @binding(3) var linear: sampler;
@group(1) @binding(4) var sceneDepth: texture_depth_multisampled_2d;

struct Plane { @builtin(position) @invariant clip: vec4f, @location(0) world: vec3f }

fn fogAt(world: vec2f) -> vec4f { return textureSampleLevel(surface, linear, uvOf(world), 0.0); }

@vertex fn vs(@builtin(vertex_index) vertex: u32) -> Plane {
  let corners = array(vec2u(0, 0), vec2u(1, 0), vec2u(0, 1), vec2u(0, 1), vec2u(1, 0), vec2u(1, 1));
  let quad = vertex / 6u;
  let xz = (vec2f(vec2u(quad % quads, quad / quads) + corners[vertex % 6u]) / f32(quads) - 0.5) * arena;
  let world = vec3f(xz.x, mix(u.level, fogAt(xz).x, u.displace), xz.y);
  return Plane(camera.viewProj * vec4f(world, 1), world);
}

@fragment fn none() {}

fn sunlit(p: vec3f) -> f32 {
  let c = (camera.light * vec4f(p, 1)).xyz;
  return textureSampleCompareLevel(shadowMap, compare, c.xy * vec2f(0.5, -0.5) + 0.5, c.z);
}
fn pixelNoise(p: vec2f) -> f32 { return fract(52.9829189 * fract(dot(p, vec2f(0.06711056, 0.00583715)))); }

@fragment fn fs(v: Plane) -> @location(0) vec4f {
  let ray = v.world - u.eye.xyz;
  let start = length(ray);
  let dir = ray / start;
  // Length of the ray from the plane to the solid behind it, for each MSAA sample
  let ndc = v.clip.xy / vec2f(textureDimensions(sceneDepth)) * vec2f(2, -2) + vec2f(-1, 1);
  var room: vec4f;
  for (var i = 0; i < 4; i++) {
    let solid = camera.invViewProj * vec4f(ndc, textureLoad(sceneDepth, vec2i(v.clip.xy), i), 1);
    room[i] = distance(solid.xyz / solid.w, u.eye.xyz) - start;
  }
  let deepest = min(max(max(room.x, room.y), max(room.z, room.w)), 14.0);
  if (deepest <= 0.0) { discard; }

  if (u.view > 0.0) {
    let fog = fogAt(v.world.xz);
    if (u.view == 1.0) { return vec4f(mix(vec3f(0.01, 0.05, 0.3), vec3f(1.6, 0.9, 0.2), saturate(fog.x / u.level * 0.5)), 1); }
    if (u.view == 2.0) { return vec4f(max(0.15 + fog.zw * 0.6, vec2f(0)), 0.15 + length(fog.zw) * 0.3, 1); }
    return vec4f(vec3f(fog.y * 0.6), 1);
  }

  let sun = u.sun.xyz;
  let phase = 0.55 + 0.23 / pow(1.49 - 1.4 * dot(dir, sun), 1.5); // isotropic + forward lobe, g = 0.7
  let e = 0.08;
  let slope = vec2f(fogAt(v.world.xz + vec2f(e, 0)).x - fogAt(v.world.xz - vec2f(e, 0)).x, fogAt(v.world.xz + vec2f(0, e)).x - fogAt(v.world.xz - vec2f(0, e)).x);
  let n = normalize(vec3f(-slope.x, 2.0 * e, -slope.y));
  // Shadow and relief of the lamps change little inside the thin fog: once for each pixel.
  var lampGain: array<f32, lampCount>;
  for (var i = 0u; i < lampCount; i++) {
    let ray = lampAt(i) - v.world;
    if (lampReaches(ray)) { lampGain[i] = (0.35 + 0.65 * saturate(dot(n, normalize(ray)))) * lampShadow(i, v.world); }
  }
  let count = max(u.taps, 1.0);
  let jitter = pixelNoise(v.clip.xy);
  var clear = 1.0;
  var glow = vec3f(0);
  for (var i = 0.0; i < count; i += 1.0) {
    // Taps get wider with depth: the front of the fog hides the back.
    let span = deepest * (2.0 * i + 1.0) / (count * count);
    let t = deepest * i * i / (count * count) + span * jitter;
    let p = v.world + dir * t;
    let fog = fogAt(p.xz);
    let depth = fog.x - p.y;
    let amount = fog.y * smoothstep(0.0, 0.3 * u.level, depth) * dot(step(vec4f(t), room), vec4f(0.25));
    let stop = 1.0 - exp(-amount * u.density * span);
    let above = p + sun * 0.4;
    let cover = max(depth, 0.0) + 2.0 * max(fogAt(above.xz).x - above.y, 0.0);
    let direct = sunColor * u.sunlight * 0.42 * phase * exp(-0.55 * u.density * cover) * sunlit(p);
    var lamps = vec3f(0);
    for (var j = 0u; j < lampCount; j++) {
      if (lampGain[j] > 0.0) { lamps += lampLight(j, lampAt(j) - p) * lampGain[j]; }
    }
    lamps *= exp(-0.8 * u.density * max(depth, 0.0));
    glow += clear * stop * (direct + lamps + skyColor * u.sky * (0.45 + 0.55 * exp(-1.5 * max(depth, 0.0))));
    clear *= 1.0 - stop;
  }
  return vec4f(glow, 1.0 - clear);
}
