// 2D fluid on the floor. Velocity in m/s sits on the right and lower cell faces.
// velocity: xy flow, z curl. pressure: x pressure, y divergence, z solid. fog: x height - 1, yz texture offset in m.
@group(0) @binding(0) var<uniform> u: Scene;
@group(0) @binding(1) var<storage, read> bodies: array<Body>;
@group(0) @binding(2) var linear: sampler;
@group(0) @binding(3) var a: texture_2d<f32>;
@group(0) @binding(4) var b: texture_2d<f32>;
@group(0) @binding(5) var out: texture_storage_2d<rgba16float, write>;

const cell = arena / f32(grid);
const X = vec2i(1, 0);
const Y = vec2i(0, 1);

fn at(t: texture_2d<f32>, p: vec2i) -> vec4f { return textureLoad(t, clamp(p, vec2i(0), vec2i(grid - 1)), 0); }
fn uvAt(id: vec2u) -> vec2f { return (vec2f(id) + 0.5) / vec2f(textureDimensions(out)); }
fn worldAt(p: vec2i) -> vec2f { return (vec2f(p) + 0.5) * cell - arena * 0.5; }

fn solid(p: vec2i) -> bool {
  if (any(p < vec2i(0)) || any(p >= vec2i(grid))) { return true; }
  for (var i = 0u; i < arrayLength(&bodies); i++) {
    let body = bodies[i];
    if (body.kind == columnKind && distance(worldAt(p), body.center.xz) < body.half.x) { return true; }
  }
  return false;
}
fn openFaces(p: vec2i, v: vec2f) -> vec2f {
  return select(v, vec2f(0), vec2<bool>(solid(p)) | vec2<bool>(solid(p + X), solid(p + Y)));
}
// Flow out of a cell. The faces on the border of the grid are closed.
fn outflow(t: texture_2d<f32>, p: vec2i) -> f32 {
  let v = at(t, p).xy;
  return v.x + v.y - select(at(t, p - X).x, 0.0, p.x == 0) - select(at(t, p - Y).y, 0.0, p.y == 0);
}
// Grip of the player on the fog: 1 at the feet, less with distance and jump height
fn grip(p: vec2i, radius: f32) -> f32 {
  let d = (worldAt(p) - u.player.xz) / (u.player.w * radius);
  return exp(-dot(d, d) - u.player.y / u.level);
}

@compute @workgroup_size(8, 8) fn advect(@builtin(global_invocation_id) id: vec3u) {
  let p = vec2i(id.xy);
  let here = at(a, p);
  var v = textureSampleLevel(a, linear, uvAt(id.xy) - here.xy * u.dt / arena, 0.0).xy * exp(-u.drag * u.dt);
  // Vorticity confinement
  let slope = vec2f(abs(at(a, p + X).z) - abs(at(a, p - X).z), abs(at(a, p + Y).z) - abs(at(a, p - Y).z));
  let n = slope / (length(slope) + 1e-4);
  v += vec2f(n.y, -n.x) * here.z * u.swirl * u.dt;
  v = mix(v, u.motion.xz, grip(p, 1.1));
  textureStore(out, id.xy, vec4f(openFaces(p, v), 0, 0));
}

// The feet are a source when they move or fall, and a sink when they rise. High fog spreads, holes close.
@compute @workgroup_size(8, 8) fn divergence(@builtin(global_invocation_id) id: vec3u) {
  let p = vec2i(id.xy);
  if (solid(p)) { textureStore(out, id.xy, vec4f(0, 0, 1, 0)); return; }
  let step = length(u.motion.xz) * u.push * grip(p, 1.3);
  let jump = (max(-u.motion.y, 0.0) - 0.4 * max(u.motion.y, 0.0)) * u.lift * grip(p, 2.6);
  textureStore(out, id.xy, vec4f(0, outflow(a, p) - (step + jump + u.leveling * at(b, p).x) * cell, 0, 0));
}

fn pressureAt(p: vec2i, center: f32) -> f32 {
  let c = at(a, p);
  return select(c.x, center, c.z > 0.5 || any(p < vec2i(0)) || any(p >= vec2i(grid)));
}
// Screened: the push fades over u.reach, so the fog piles up into a ridge around the source.
@compute @workgroup_size(8, 8) fn jacobi(@builtin(global_invocation_id) id: vec3u) {
  let p = vec2i(id.xy);
  let c = at(a, p);
  let sum = pressureAt(p + X, c.x) + pressureAt(p - X, c.x) + pressureAt(p + Y, c.x) + pressureAt(p - Y, c.x);
  let screen = cell / u.reach;
  textureStore(out, id.xy, vec4f((sum - c.y) / (4.0 + screen * screen), c.yzw));
}

@compute @workgroup_size(8, 8) fn project(@builtin(global_invocation_id) id: vec3u) {
  let p = vec2i(id.xy);
  let v = at(a, p).xy - vec2f(at(b, p + X).x, at(b, p + Y).x) + at(b, p).x;
  let curl = 0.5 * (at(a, p + X).y - at(a, p - X).y - at(a, p + Y).x + at(a, p - Y).x);
  textureStore(out, id.xy, vec4f(openFaces(p, v), curl, 0));
}

@compute @workgroup_size(8, 8) fn transport(@builtin(global_invocation_id) id: vec3u) {
  let p = vec2i(id.xy);
  let v = at(b, p).xy;
  let source = textureSampleLevel(a, linear, uvAt(id.xy) - v * u.dt / arena, 0.0);
  let height = min((source.x + 1.0) * exp(-clamp(outflow(b, p) / cell, -30.0, 30.0) * u.dt), 2.0) - 1.0;
  textureStore(out, id.xy, vec4f(height * exp(-u.refill * u.dt), (source.yz - v * u.dt) * exp(-0.25 * u.dt), 0));
}

// What the plane reads: x height in m, y density, zw flow. The noise lookup moves with the fluid.
@compute @workgroup_size(8, 8) fn surface(@builtin(global_invocation_id) id: vec3u) {
  let uv = uvAt(id.xy);
  let fog = textureSampleLevel(a, linear, uv, 0.0);
  let q = ((uv - 0.5) * arena + fog.yz * u.warp) * u.scale;
  let wind = u.time * u.drift;
  let bend = vec2f(noise3(vec3f(q, wind)), noise3(vec3f(q + 31.7, wind))) - 0.5;
  let puff = smoothstep(0.2, 0.8, fbm3(vec3f(q + bend * 1.6 + vec2f(wind, 0), wind * 1.7), 5u));
  // Where the flow squeezes the texture, its detail would turn into spikes.
  let e = 1.5 / f32(grid);
  let squeeze = length(textureSampleLevel(a, linear, uv + vec2f(e, 0), 0.0).yz - textureSampleLevel(a, linear, uv - vec2f(e, 0), 0.0).yz)
    + length(textureSampleLevel(a, linear, uv + vec2f(0, e), 0.0).yz - textureSampleLevel(a, linear, uv - vec2f(0, e), 0.0).yz);
  let billow = mix(puff, 0.5, smoothstep(0.5, 2.5, squeeze * u.warp / (3.0 * cell)));
  let height = fog.x + 1.0;
  textureStore(out, id.xy, vec4f(
    u.level * height * (1.0 + u.relief * (billow * 2.0 - 1.0)),
    smoothstep(0.0, 0.7, height) * mix(1.0, 0.15 + 1.7 * billow, saturate(u.relief * 1.6)),
    textureSampleLevel(b, linear, uv, 0.0).xy));
}
