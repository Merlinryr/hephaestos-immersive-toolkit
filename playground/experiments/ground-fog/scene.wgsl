@group(1) @binding(0) var shadowMap: texture_depth_2d;
@group(1) @binding(1) var compare: sampler_comparison;

struct Solid {
  @builtin(position) clip: vec4f,
  @location(0) world: vec3f,
  @location(1) normal: vec3f,
  @location(2) @interpolate(flat) kind: f32,
  @location(3) @interpolate(flat) body: u32,
}

// One lathe of 17 strips gives every body. The middle strip is the side; a box snaps the circle to 4 corners.
fn lathe(vertex: u32, body: Body) -> Solid {
  let corners = array(vec2u(0, 0), vec2u(1, 0), vec2u(0, 1), vec2u(0, 1), vec2u(1, 0), vec2u(1, 1));
  let corner = corners[vertex % 6u];
  let quad = vertex / 6u;
  let angle = (f32(quad % segments + corner.x) + 0.5) / f32(segments) * 6.2831853;
  let line = quad / segments + corner.y;
  let top = line > 8u;
  let circle = vec2f(cos(angle), sin(angle));
  var o: Solid;
  o.kind = body.kind;
  if (body.kind == pillKind || body.kind == lampKind) {
    let tilt = select(f32(line) / 8.0 - 1.0, (f32(line) - 9.0) / 8.0, top) * 1.5707963;
    o.normal = vec3f(circle * cos(tilt), sin(tilt)).xzy;
    let core = body.half.y - body.half.x;
    o.world = body.center + o.normal * body.half.x + vec3f(0, select(-core, core, top), 0);
  } else {
    var ring = select(circle, sign(circle), body.kind == boxKind);
    if (line == 0u || line == 17u) { ring = vec2f(0); }
    o.normal = vec3f(circle, 0).xzy;
    o.world = body.center + vec3f(ring, select(-1.0, 1.0, top)).xzy * body.half.xyz;
  }
  return o;
}

@vertex fn vs(@builtin(vertex_index) vertex: u32, @builtin(instance_index) i: u32) -> Solid {
  var o = lathe(vertex, bodies[i]);
  o.clip = camera.viewProj * vec4f(o.world, 1);
  o.body = i;
  return o;
}
@vertex fn vsShadow(@builtin(vertex_index) vertex: u32, @builtin(instance_index) i: u32) -> @builtin(position) vec4f {
  return camera.light * vec4f(lathe(vertex, bodies[i]).world, 1);
}

// 1 m grid. Lines thinner than a pixel fade out.
fn lines(p: vec2f, pixel: vec2f) -> f32 {
  let size = 0.012;
  let w = max(pixel, vec2f(1e-4));
  let d = abs(fract(p - 0.5) - 0.5);
  let cover = saturate((size - d) / w + 0.5) * saturate(size * 2.0 / w);
  return max(cover.x, cover.y);
}

@fragment fn fs(v: Solid) -> @location(0) vec4f {
  let view = normalize(u.eye.xyz - v.world);
  let pixel = fwidth(v.world);
  let face = normalize(cross(dpdx(v.world), dpdy(v.world)));
  if (v.kind == lampKind) { return vec4f(lampColors[v.body - firstLamp()] * u.lamps, 1); }
  var n = face * sign(dot(face, view));
  if (v.kind == pillKind || (v.kind == columnKind && abs(n.y) < 0.5)) { n = normalize(v.normal); }

  var albedo = vec3f(0.9, 0.24, 0.05);
  if (v.kind == columnKind) { albedo = vec3f(0.34); }
  if (v.kind == boxKind) {
    let m = abs(n);
    var p = v.world.xz;
    var w = pixel.xz;
    if (m.x > 0.5) { p = v.world.zy; w = pixel.zy; } else if (m.z > 0.5) { p = v.world.xy; w = pixel.xy; }
    let cells = vec2i(floor(p));
    albedo = vec3f(0.15 + 0.035 * f32((cells.x + cells.y) & 1) + 0.1 * lines(p, w));
  }
  let sun = u.sun.xyz;
  let facing = saturate(dot(n, sun));
  let gloss = 0.12 * pow(saturate(dot(n, normalize(view + sun))), 40.0) * sign(facing);
  let lit = shadowPcf(shadowMap, compare, camera.light, v.world, n, sun, shadowTexel, 2.5, v.clip.xy);
  var light = albedo * skyColor * u.sky * (0.65 + 0.35 * n.y) + (albedo * facing + gloss) * lit * sunColor * u.sunlight * 0.6;
  for (var i = 0u; i < lampCount; i++) {
    let ray = lampAt(i) - v.world;
    if (!lampReaches(ray)) { continue; }
    let l = normalize(ray);
    let shine = 0.25 * pow(saturate(dot(n, normalize(view + l))), 40.0);
    light += (albedo + shine) * saturate(dot(n, l)) * lampLight(i, ray) * lampShadow(i, v.world);
  }
  return vec4f(light, 1);
}
