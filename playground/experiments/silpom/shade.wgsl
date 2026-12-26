struct Pixel { ro: vec3f, rd: vec3f, spread: f32, backdrop: vec3f }

fn pixel(pos: vec2f) -> Pixel {
  let p = ((pos + u.jitter) / u.size * 2.0 - 1.0) * vec2f(u.frame.x, -u.frame.y);
  let f = -normalize(u.eye.xyz);
  let r = normalize(cross(f, vec3f(0, 1, 0)));
  let glow = exp(-2.8 * dot(p, p) / dot(u.frame, u.frame));
  return Pixel(u.eye.xyz, normalize(f + r * p.x + cross(r, f) * p.y), 2.0 * u.frame.y / u.size.y, mix(vec3f(0.0015), vec3f(0.014, 0.015, 0.018), glow));
}
fn sunRay(pos: vec2f) -> vec3f {
  let r = hash22(pos + u.index * vec2f(37.0, 113.0));
  let a = 6.2831853 * r.x;
  let s = normalize(u.sun.xyz);
  let t = normalize(cross(s, vec3f(0.31, 0.2, 0.93)));
  return normalize(s + radians(u.sunSize) * sqrt(r.y) * (cos(a) * t + sin(a) * cross(s, t)));
}
fn normalAt(c: Chart, uv: vec2f, lod: f32) -> vec3f {
  let g = textureSampleLevel(slopes, linear, vec2f(uv.x, 1.0 - uv.y), lod).rg * u.depth / c.scale;
  return normalize(c.n - g.x * c.t - g.y * c.b);
}
fn lodAt(x: Pixel, t: f32) -> f32 {
  return max(log2(t * x.spread / texel), 0.0);
}
fn ggx(n: vec3f, v: vec3f, l: vec3f, rough: f32) -> f32 {
  let h = normalize(v + l);
  let a2 = pow(rough, 4.0);
  let d = dot(n, h) * dot(n, h) * (a2 - 1.0) + 1.0;
  let k = 0.125 * (rough + 1.0) * (rough + 1.0);
  let nl = max(dot(n, l), 0.0);
  let nv = max(dot(n, v), 1e-3);
  let f = 0.04 + 0.96 * pow(1.0 - max(dot(h, v), 0.0), 5.0);
  return nl * f * a2 / (PI * d * d) / (4.0 * (nl * (1.0 - k) + k) * (nv * (1.0 - k) + k));
}
// The views of the debug panel, in display values
fn inspect(uv: vec2f, n: vec3f, ao: f32, sun: f32) -> vec3f {
  switch i32(u.view) {
    case 1: { return n * 0.5 + 0.5; }
    case 2: { return vec3f(heightAt(uv)); }
    case 3: { return vec3f(ao); }
    case 4: { return vec3f(sun); }
    default: {
      let k = 4.0 * saturate(taken / 128.0);
      return saturate(vec3f(k - 2.0, min(k, 4.0 - k), 2.0 - k));
    }
  }
}
fn lit(uv: vec2f, n: vec3f, v: vec3f, lod: f32, sun: f32) -> vec3f {
  let at = vec2f(uv.x, 1.0 - uv.y);
  let ao = textureSampleLevel(occlusion, linear, at, lod).r;
  if (u.view > 0.0) { return inspect(uv, n, ao, sun); }
  let base = textureSampleLevel(albedo, linear, at, lod) * vec4f(1, 1, 1, u.roughness);
  let l = normalize(u.sun.xyz);
  let rim = normalize(vec3f(-0.85, 0.25, -0.5));
  var c = vec3f(6.4, 5.4, 3.9) * u.sunlight * sun * (base.rgb / PI * max(dot(n, l), 0.0) + ggx(n, v, l, base.a));
  c += vec3f(0.6, 0.9, 1.5) * u.rim * ao * (base.rgb / PI * max(dot(n, rim), 0.0) + ggx(n, v, rim, base.a));
  let sky = mix(vec3f(0.09, 0.085, 0.06), vec3f(0.3, 0.33, 0.38), 0.5 + 0.5 * n.y);
  return c + base.rgb * sky * u.sky * ao;
}

@fragment fn silpom(in: VsOut) -> @location(0) vec4f {
  let x = pixel(in.pos.xy);
  let limits = span(x.ro, x.rd);
  if (limits.x > limits.y) { return vec4f(x.backdrop, 1); }
  let finest = select(floor(lodAt(x, limits.x)), 0.0, reference);
  let hit = march(x.ro, x.rd, limits, finest);
  if (!hit.found) { return vec4f(x.backdrop, 1); }
  let p = x.ro + x.rd * hit.t;
  let c = chart(p);
  let lod = lodAt(x, hit.t);
  let n = normalAt(c, c.uv, lod);
  let l = sunRay(in.pos.xy);
  var sun = 0.0;
  if (dot(n, l) > 0.0) {
    let origin = p + (c.n + l) * 1.5 * texel;
    sun = select(1.0, 0.0, march(origin, l, vec2f(0.0, span(origin, l).y), select(finest + u.shadowLevel, 0.0, reference)).found);
  }
  return vec4f(lit(c.uv, n, -x.rd, lod, sun), 1);
}

@fragment fn pom(in: VsOut) -> @location(0) vec4f {
  let x = pixel(in.pos.xy);
  let limits = span(x.ro, x.rd);
  if (limits.x > limits.y) { return vec4f(x.backdrop, 1); }
  let hit = surface(x.ro, x.rd, limits);
  if (!hit.found) { return vec4f(x.backdrop, 1); }
  let c = chart(x.ro + x.rd * hit.t);
  let basis = mat3x3f(c.t, c.b, c.n);
  let q = parallax(c, -x.rd * basis);
  let lod = lodAt(x, hit.t);
  let sun = parallaxShadow(c, q, sunRay(in.pos.xy) * basis, hash12(in.pos.xy + u.index * 17.0));
  return vec4f(lit(q.xy, normalAt(c, q.xy, lod), -x.rd, lod, sun), 1);
}
