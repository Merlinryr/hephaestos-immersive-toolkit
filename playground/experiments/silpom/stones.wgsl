// One tile = 12 x 12 courses. 6 stones per course, periodic on both axes.
const tileCourses = 12.0;
@group(0) @binding(0) var<uniform> m: Material;

fn wrapHash(i: vec2f, period: vec2f, seed: f32) -> vec2f {
  return hash22(i - floor(i / period) * period + seed * 131.0);
}
fn gradient(i: vec2f, f: vec2f, period: f32, seed: f32) -> f32 {
  let a = 6.2831853 * wrapHash(i, vec2f(period), seed).x;
  return dot(vec2f(cos(a), sin(a)), f);
}
fn perlin(p: vec2f, period: f32, seed: f32) -> f32 {
  let i = floor(p);
  let f = p - i;
  let w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return 1.4 * mix(
    mix(gradient(i, f, period, seed), gradient(i + vec2f(1, 0), f - vec2f(1, 0), period, seed), w.x),
    mix(gradient(i + vec2f(0, 1), f - vec2f(0, 1), period, seed), gradient(i + vec2f(1, 1), f - vec2f(1, 1), period, seed), w.x), w.y);
}
// p in courses; tileCourses * scale must be whole
fn fbm(p: vec2f, scale: f32, octaves: i32, seed: f32) -> f32 {
  var sum = 0.0;
  var gain = 0.5;
  var s = scale;
  for (var i = 0; i < octaves; i++) {
    sum += gain * perlin(p * s, tileCourses * s, seed + f32(i));
    s *= 2.0;
    gain *= 0.5;
  }
  return sum;
}
fn smin(a: f32, b: f32, k: f32) -> f32 {
  let h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * k * 0.25;
}

struct Joint { x: f32, slant: f32 }
fn jointAt(k: f32, row: f32) -> Joint {
  let r = wrapHash(vec2f(k, row), vec2f(6.0, tileCourses), 1.0) - 0.5;
  return Joint(2.0 * k + (row % 2.0) + 1.2 * r.x, 1.4 * r.y * abs(r.y));
}
fn side(j: Joint, p: vec2f) -> f32 {
  return (p.x - j.x - j.slant * (p.y - 0.5)) / sqrt(1.0 + j.slant * j.slant);
}

struct Stone { edge: f32, local: vec2f, id: vec2f, tilt: vec2f }
fn stoneAt(q: vec2f) -> Stone {
  let row = floor(q.y);
  let p = vec2f(q.x, q.y - row);
  let wrapped = row - floor(row / tileCourses) * tileCourses;
  var k = floor((q.x - wrapped % 2.0) * 0.5);
  if (side(jointAt(k, wrapped), p) < 0.0) { k -= 1.0; }
  else if (side(jointAt(k + 1.0, wrapped), p) > 0.0) { k += 1.0; }
  let a = jointAt(k, wrapped);
  let b = jointAt(k + 1.0, wrapped);
  let local = vec2f(p.x - 0.5 * (a.x + b.x), p.y - 0.5);
  var id = wrapHash(vec2f(k, wrapped), vec2f(6.0, tileCourses), 2.0);
  var edge = smin(min(p.y, 1.0 - p.y), min(side(a, p), -side(b, p)), 0.16);
  // Some stones are two thin courses, some are cracked across.
  let cut = wrapHash(vec2f(k, wrapped), vec2f(6.0, tileCourses), 3.0);
  if (cut.x < 0.42) {
    let n = normalize(select(vec2f(1.0, 1.8 * (cut.y - 0.5)), vec2f(0.24 * (cut.y - 0.5), 1.0), cut.x < 0.2));
    let d = dot(local, n) - 0.12 * (cut.y - 0.5);
    edge = smin(edge, abs(d) + 0.012, 0.1);
    id = fract(id + select(0.0, 0.47, d > 0.0));
  }
  return Stone(edge, local, id, hash22(id * 4096.0) - 0.5);
}

struct Leaf { height: f32, tone: f32 }
// Overlapping leaflets. A leaflet grows where the coverage beats its own threshold.
fn leaves(q: vec2f, scale: f32, coverage: f32, seed: f32) -> Leaf {
  let p = q * scale;
  let cell = floor(p);
  var best = Leaf(0.0, 0.0);
  for (var y = -1.0; y <= 1.0; y += 1.0) {
    for (var x = -1.0; x <= 1.0; x += 1.0) {
      let c = cell + vec2f(x, y);
      let r = wrapHash(c, vec2f(tileCourses * scale), seed);
      let s = wrapHash(c, vec2f(tileCourses * scale), seed + 1.0);
      if (s.x > coverage) { continue; }
      let d = p - c - 0.15 - 0.7 * r;
      let angle = 6.2831853 * s.y;
      let l = vec2f(dot(d, vec2f(cos(angle), sin(angle))), dot(d, vec2f(-sin(angle), cos(angle))));
      let e = l / vec2f(0.82, 0.34 * (1.0 - 0.55 * l.x));
      let body = 1.0 - dot(e, e);
      if (body <= 0.0) { continue; }
      let h = (0.45 + 0.55 * r.x) * sqrt(body) - 0.18 * (1.0 - smoothstep(0.0, 0.07, abs(l.y)));
      if (h > best.height) { best = Leaf(h, r.y); }
    }
  }
  return best;
}

struct Bake { @location(0) height: vec4f, @location(1) albedo: vec4f }
@fragment fn fs(v: VsOut) -> Bake {
  let p = vec2f(v.uv.x, 1.0 - v.uv.y) * tileCourses;
  let wobble = vec2f(fbm(p, 1.0, 5, 10.0), fbm(p, 1.0, 5, 20.0));
  // The sphere changes its repeat count at courses 2 and 10: keep these two joints straight.
  let hold = smoothstep(0.0, 0.25, min(abs(p.y - 2.0), abs(p.y - 10.0)));
  let stone = stoneAt(p + wobble * m.irregularity * vec2f(0.24, 0.2 * hold));

  let broad = fbm(p, 2.0, 4, 30.0);
  let grain = fbm(p, 16.0, 4, 40.0);
  let e = saturate((stone.edge - m.joint) / max(m.wear + 0.12 * broad, 0.02));
  let dome = sqrt(1.0 - (1.0 - e) * (1.0 - e));
  let pitCell = floor(p * 4.0);
  let pr = wrapHash(pitCell, vec2f(48.0), 5.0);
  let ps = wrapHash(pitCell, vec2f(48.0), 6.0);
  let pitRadius = 0.09 + 0.17 * ps.y;
  let pitAt = length(p * 4.0 - pitCell - 0.3 - 0.4 * pr) + 0.12 * grain;
  let pit = (1.0 - smoothstep(0.55 * pitRadius, pitRadius, pitAt)) * step(ps.x, m.pits);
  let face = 0.66 + 0.2 * stone.id.x + dot(stone.local, stone.tilt * vec2f(0.2, 0.5)) + 0.12 * broad + 0.014 * grain - 0.16 * pit;
  let soil = 0.1 + 0.12 * fbm(p, 4.0, 4, 50.0) + 0.05 * grain;
  let rock = mix(soil, face, dome);

  // Moss holds on the top of each stone, in the joints and in damp patches.
  let damp = fbm(p, 0.5, 5, 60.0);
  let ledge = smoothstep(0.05, 0.5, stone.local.y);
  let gap = 1.0 - e;
  let coverage = saturate(1.9 * damp + 0.5 * ledge + 0.5 * gap * gap + m.moss + 0.5 * broad);
  let big = leaves(p, 16.0, coverage, 70.0);
  let small = leaves(p, 27.0, coverage * 1.15, 80.0);
  let leaf = max(big.height, 0.75 * small.height);
  let tone = select(small.tone, big.tone, big.height >= 0.75 * small.height);
  let carpet = smoothstep(0.35, 0.95, coverage);
  let green = max(smoothstep(0.0, 0.12, leaf), 0.85 * carpet);
  let height = saturate(rock + 0.04 * carpet + 0.05 * leaf);

  let warm = mix(vec3f(0.092, 0.088, 0.09), vec3f(0.135, 0.105, 0.062), smoothstep(0.15, 0.85, stone.id.y + 0.6 * broad));
  var c = warm * (0.8 + 0.45 * stone.id.x) * (1.0 + 0.35 * grain + 0.9 * broad + 0.5 * fbm(p, 64.0, 2, 95.0));
  c = mix(c, vec3f(0.16, 0.095, 0.03), 0.5 * smoothstep(0.12, 0.42, fbm(p, 1.0, 5, 90.0) + 0.25 * gap));
  c *= 1.0 - 0.55 * pit;
  c = mix(vec3f(0.04, 0.034, 0.014), c, smoothstep(0.05, 0.6, dome));
  let moss = mix(vec3f(0.032, 0.045, 0.006), mix(vec3f(0.06, 0.105, 0.012), vec3f(0.17, 0.2, 0.025), tone), smoothstep(0.05, 0.8, leaf));
  let rough = mix(0.7 + 0.4 * grain, 0.95, green);
  return Bake(vec4f(height), vec4f(max(mix(c, moss, green), vec3f(0)), saturate(rough)));
}
