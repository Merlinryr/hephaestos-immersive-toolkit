@group(0) @binding(0) var src: texture_3d<f32>;
@group(0) @binding(1) var dst: texture_storage_3d<rgba16float, write>;
@group(0) @binding(2) var<uniform> u: Scene;
@group(0) @binding(3) var linear: sampler;
@group(0) @binding(4) var pressure: texture_3d<f32>;

const X = vec3i(1, 0, 0);
const Y = vec3i(0, 1, 0);
const Z = vec3i(0, 0, 1);

fn cell(p: vec3i) -> vec4f {
  return textureLoad(src, clamp(p, vec3i(0), vec3i(textureDimensions(src)) - 1), 0);
}

@compute @workgroup_size(4,4,4)
fn advect(@builtin(global_invocation_id) id: vec3u) {
  let n = vec3f(textureDimensions(src));
  let p = vec3f(id) + 0.5;
  let back = p - cell(vec3i(id)).xyz * u.dt;
  let v = textureSampleLevel(src, linear, back / n, 0.0).xyz;
  let world = (p - n * 0.5) * voxel;
  let d = world.xy - u.cursor * (1.0 - world.z / lens);
  let speed = min(length(u.speed), 3.0);
  let influence = exp(-dot(d, d) * 21.0 - 0.96 * world.z * world.z);
  let whirl = vec2f(-d.y, d.x) * (1.0 + world.z);
  let jet = vec3f(u.speed + whirl * (speed + u.press * 4.0), speed * 0.95 + u.press * 1.8);
  textureStore(dst, id, vec4f(v + jet * (u.dt * 115.0 * u.stir * influence), 0.0));
}

@compute @workgroup_size(4,4,4)
fn divergence(@builtin(global_invocation_id) id: vec3u) {
  let p = vec3i(id);
  let delta = cell(p).xyz - vec3f(cell(p-X).x, cell(p-Y).y, cell(p-Z).z);
  textureStore(dst, id, vec4f(0.0, delta.x + delta.y + delta.z, 0.0, 0.0));
}

@compute @workgroup_size(4,4,4)
fn jacobi(@builtin(global_invocation_id) id: vec3u) {
  let p = vec3i(id);
  let div = cell(p).y;
  let total = cell(p-X).x + cell(p+X).x + cell(p-Y).x + cell(p+Y).x + cell(p-Z).x + cell(p+Z).x;
  textureStore(dst, id, vec4f((total - div) / 6.0, div, 0.0, 0.0));
}

fn potential(p: vec3i) -> f32 {
  return textureLoad(pressure, min(p, vec3i(textureDimensions(pressure)) - 1), 0).x;
}

@compute @workgroup_size(4,4,4)
fn project(@builtin(global_invocation_id) id: vec3u) {
  let p = vec3i(id);
  let n = vec3f(textureDimensions(src));
  let uv = (vec3f(p) + 0.5) / n;
  let v = textureSampleLevel(src, linear, uv, 0.0).xyz;
  let gradient = vec3f(potential(p+X), potential(p+Y), potential(p+Z)) - potential(p);
  let wall = min(uv, 1.0 - uv) * n;
  let decay = smoothstep(0.0, 2.5, min(wall.x, min(wall.y, wall.z))) * exp(-2.95 * u.dt);
  textureStore(dst, id, vec4f((v - gradient) * decay, 0.0));
}
