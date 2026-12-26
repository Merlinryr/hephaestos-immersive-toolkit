@group(0) @binding(0) var<uniform> u: Scene;
@group(0) @binding(1) var linear: sampler;
@group(0) @binding(2) var heights: texture_2d<f32>;
@group(0) @binding(3) var peaks: texture_2d<f32>;
@group(0) @binding(4) var slopes: texture_2d<f32>;
@group(0) @binding(5) var albedo: texture_2d<f32>;
@group(0) @binding(6) var occlusion: texture_2d<f32>;
@group(0) @binding(7) var nearest: sampler;

const PI = 3.14159265;
const texel = tile / size;

// Exact coordinates of a point in the shell. No flat-surface approximation.
struct Chart {
  uv: vec2f,
  d: f32,         // signed distance to the top of the shell
  n: vec3f, t: vec3f, b: vec3f,
  scale: vec2f,   // world length of one tile unit on t and b
  radius: f32,    // distance to the centre of curvature
  curve: f32,     // tile units per radian around it
  seam: f32,      // distance to a jump in the uv
}

fn sphereChart(p: vec3f) -> Chart {
  let r = length(p);
  let n = p / r;
  let lat = asin(clamp(n.y, -1.0, 1.0));
  // Half as many stones past 60 degrees, where a course is half as long.
  let repeat = select(2.0, 1.0, abs(lat) > PI / 3.0);
  let around = max(length(p.xz), 1e-6);
  let t = vec3f(p.z, 0.0, -p.x) / around;
  let uv = vec2f(atan2(p.x, p.z) / (2.0 * PI) * repeat, lat / PI + 0.5);
  return Chart(uv, r - 1.0, n, t, cross(n, t), vec2f(2.0 * around / repeat, r), around, 0.5 * repeat,
    abs(abs(lat) - PI / 3.0) * (1.0 - u.depth));
}

// Rounded box: the uv follows the arc length around the edges.
fn boxChart(p: vec3f) -> Chart {
  let c = u.body.xyz;
  let r = u.body.w;
  let s = select(vec3f(-1), vec3f(1), p >= vec3f(0));
  let e = abs(p) - c;
  let q = max(e, vec3f(1e-6));
  let radius = length(q);
  let n = s * q / radius;
  let top = max(e.x, max(e.y, e.z));
  let m = s * (min(abs(p), c) + r * atan2(q, vec3f(max(top, 1e-6))) * step(vec3f(0), e));
  let L = c + r * PI / 4.0;
  let k = select(vec3f(1), vec3f(radius / r), e > vec3f(0));
  var w: vec2f;
  var t: vec3f;
  var b = vec3f(0, 1, 0);
  var scale: vec2f;
  if (e.y == top) {
    w = vec2f(m.x, s.y * (L.y + L.z - m.z));
    t = vec3f(1, 0, 0);
    b = vec3f(0, 0, -s.y);
    scale = k.xz;
  } else if (e.z == top) {
    w = vec2f(select(2.0 * (L.x + L.z) - m.x, m.x, s.z > 0.0), m.y);
    t = vec3f(s.z, 0, 0);
    scale = k.xy;
  } else {
    w = vec2f(select(3.0 * (L.x + L.z) + m.z, L.x + L.z - m.z, s.x > 0.0), m.y);
    t = vec3f(0, 0, -s.x);
    scale = k.zy;
  }
  // Only the borders of the top and bottom faces break the uv.
  // The half-course offset wraps the stones over the top edge.
  return Chart(w / tile + vec2f(0, 0.5 + 1.0 / 24.0), radius - r, n, normalize(t - n * dot(t, n)), normalize(b - n * dot(b, n)),
    scale, 0.8 * radius, r, abs(e.y - max(e.x, e.z)) * 0.7071);
}

fn chart(p: vec3f) -> Chart {
  if (u.body.w == 0.0) { return sphereChart(p); }
  return boxChart(p);
}

// Entry and exit of the volume around the shell; empty when x > y
fn span(ro: vec3f, rd: vec3f) -> vec2f {
  if (u.body.w == 0.0) {
    let b = dot(ro, rd);
    let h = b * b - dot(ro, ro) + 1.0;
    if (h < 0.0) { return vec2f(1, 0); }
    return vec2f(-b - sqrt(h), -b + sqrt(h));
  }
  let inv = 1.0 / rd;
  let extent = abs(inv) * (u.body.xyz + u.body.w);
  let near = -ro * inv - extent;
  let far = -ro * inv + extent;
  return vec2f(max(near.x, max(near.y, near.z)), min(far.x, min(far.y, far.z)));
}

fn heightAt(uv: vec2f) -> f32 {
  return textureSampleLevel(heights, linear, vec2f(uv.x, 1.0 - uv.y), 0.0).r;
}
// Not textureLoad: the browser adds a slow bounds check to each load with a variable level.
fn peakAt(uv: vec2f, level: f32) -> f32 {
  return textureSampleLevel(peaks, nearest, vec2f(uv.x, 1.0 - uv.y), level).r;
}
