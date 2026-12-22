const focal = 1.78;
const horizon = -0.145;
const eye = 1.4;
const oak = vec3f(1.48, 0.33, 33.5);
const treeFrame = vec4f(-0.445, 0.485, 1.12, -0.8);
const skyFrame = vec4f(-1.35, 1.02, 2.7, -1.42);
const sun = vec2f(-0.305, 0.257);
const light = normalize(vec3f(sun.x, sun.y - horizon, focal));

fn project(world: vec3f) -> vec2f {
  return vec2f(0, horizon) + (world.xy - vec2f(0, eye)) * (focal / world.z);
}
fn screenUV(p: vec2f, frame: vec4f) -> vec2f {
  return (p - frame.xy) / frame.zw;
}
