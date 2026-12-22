const KEY_DIR = normalize(vec3f(-0.6, 0.7, 0.6));

fn softbox(d: vec3f, c: vec3f, size: vec2f, soft: f32) -> f32 {
  let k = dot(d, c);
  if (k <= 0.0) { return 0.0; }
  let t = normalize(cross(select(vec3f(0, 1, 0), vec3f(1, 0, 0), abs(c.y) > 0.9), c));
  let p = vec2f(dot(d, t), dot(d, cross(c, t))) / k;
  let e = abs(p) - size;
  return (1.0 - smoothstep(-soft, soft, max(e.x, e.y))) * size.x * size.y / ((size.x + soft) * (size.y + soft));
}

// soft: softbox edge width; energy-normalised so wide values act as irradiance
fn studio(d: vec3f, soft: f32) -> vec3f {
  var c = mix(vec3f(0.16, 0.165, 0.17), vec3f(0.75, 0.77, 0.79), smoothstep(-0.7, 0.9, d.y));
  c += vec3f(1.0, 0.95, 0.9) * 14.0 * softbox(d, KEY_DIR, vec2f(0.5, 0.35), soft);
  c += vec3f(0.9, 0.95, 1.0) * 10.0 * softbox(d, normalize(vec3f(0.9, 0.3, -0.6)), vec2f(0.12, 0.7), soft);
  c += vec3f(1.0) * 2.0 * softbox(d, normalize(vec3f(0.8, 0.1, 0.7)), vec2f(0.4, 0.4), soft);
  c += vec3f(1.0) * 3.0 * softbox(d, vec3f(0, 1, 0), vec2f(0.7, 0.7), soft);
  c += vec3f(1.0) * 1.1 * softbox(d, normalize(vec3f(0.25, 0.35, 1.0)), vec2f(0.8, 0.3), soft);
  return c;
}
