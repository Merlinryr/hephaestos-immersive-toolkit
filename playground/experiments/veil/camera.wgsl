@group(0) @binding(2) var<uniform> u: Camera;

fn rotate(p: vec2f, r: vec2f) -> vec2f {
  return r.x * p + r.y * vec2f(-p.y, p.x);
}
fn rayPlane(uv: vec2f) -> vec2f {
  return rotate((uv - 0.5) * u.frame, u.roll) + u.aim;
}
fn projectUV(world: vec3f) -> vec2f {
  let q = project(world) - u.shift * (focal / world.z) - u.aim;
  return rotate(q, u.roll * vec2f(1, -1)) / u.frame + 0.5;
}
fn coc(diopter: f32) -> f32 {
  return cocRadius(diopter, u.focus, u.aperture, focal * 0.02025, focal);
}
fn filmRadius() -> f32 {
  return max(0.75 * abs(u.frame.y) / u.size.y, 0.54 * coc(1.0 / u.distance));
}
fn filmSpan() -> vec2f {
  return 1.0 + 2.0 * filmRadius() / abs(u.frame) + 4.0 / u.size;
}
const overscan = 1.065;
