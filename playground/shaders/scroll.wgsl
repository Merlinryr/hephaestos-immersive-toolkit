fn rotY(p: vec3f, a: f32) -> vec3f {
  let c = cos(a);
  let s = sin(a);
  return vec3f(c * p.x + s * p.z, p.y, c * p.z - s * p.x);
}

fn sdRoundBox(p: vec3f, b: vec3f, r: f32) -> f32 {
  let q = abs(p) - b;
  return length(max(q, vec3f(0))) + min(max(q.x, max(q.y, q.z)), 0.0) - r;
}

// x: distance, y: material id
fn map(p: vec3f) -> vec2f {
  let d = sdRoundBox(rotY(p, u.angle + 0.6), vec3f(0.6, 0.45, 0.3), 0.2);
  let f = p.y + 0.65;
  return select(vec2f(f, 1.0), vec2f(d, 0.0), d < f);
}

fn normalAt(p: vec3f) -> vec3f {
  let e = vec2f(1.0, -1.0) * 0.0005;
  return normalize(e.xyy * map(p + e.xyy).x + e.yyx * map(p + e.yyx).x + e.yxy * map(p + e.yxy).x + e.xxx * map(p + e.xxx).x);
}

fn shadow(ro: vec3f, rd: vec3f) -> f32 {
  var res = 1.0;
  var t = 0.02;
  for (var i = 0; i < 24; i++) {
    let h = map(ro + rd * t).x;
    res = min(res, 8.0 * h / t);
    t += clamp(h, 0.02, 0.4);
    if (res < 0.001 || t > 6.0) { break; }
  }
  return clamp(res, 0.0, 1.0);
}

fn occlusion(p: vec3f, n: vec3f) -> f32 {
  var o = 0.0;
  var s = 1.0;
  for (var i = 1; i <= 4; i++) {
    let h = 0.03 + 0.12 * f32(i);
    o += (h - map(p + n * h).x) * s;
    s *= 0.7;
  }
  return clamp(1.0 - 1.5 * o, 0.0, 1.0);
}

@fragment fn fs(@builtin(position) frag: vec4f) -> @location(0) vec4f {
  let res = vec2f(u.w, u.h);
  let ndc = vec2f(frag.x, res.y - frag.y) * 2.0 / res - 1.0;
  let uv = (ndc - vec2f(u.cx, u.cy)) * vec2f(res.x / res.y, 1.0) / u.size;
  let tg = vec3f(u.tx, u.ty, u.tz);
  let ro = tg + (vec3f(u.ex, u.ey, u.ez) - tg) * u.zoom;
  let fw = normalize(tg - ro);
  let rt = normalize(cross(fw, vec3f(0, 1, 0)));
  let rd = normalize(uv.x * rt + uv.y * cross(rt, fw) + 1.8 * fw);

  var t = 0.0;
  var id = -1.0;
  for (var i = 0; i < 96; i++) {
    let h = map(ro + rd * t);
    if (h.x < 0.001 * t) { id = h.y; break; }
    t += h.x;
    if (t > 30.0) { break; }
  }

  let bg = studio(rd, 0.8) * 0.5;
  if (id < 0.0) { return vec4f(bg, 1.0); }

  let p = ro + rd * t;
  let n = normalAt(p);
  let m = material(id, p);
  let f0 = mix(vec3f(0.04), m.albedo, m.metal);
  let lit = studio(n, 0.7) * m.albedo * (1.0 - m.metal) + specularEnv(n, -rd, m.rough, f0, hash12(frag.xy));
  let col = lit * occlusion(p, n) * mix(0.35, 1.0, shadow(p + n * 0.01, KEY_DIR));
  return vec4f(mix(col, bg, 1.0 - exp(-pow(t / 14.0, 2.0))), 1.0);
}
