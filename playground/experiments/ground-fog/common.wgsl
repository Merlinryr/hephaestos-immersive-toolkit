struct Camera { viewProj: mat4x4f, invViewProj: mat4x4f, light: mat4x4f }
struct Body { center: vec3f, kind: f32, half: vec4f }
const sunColor = vec3f(3.4, 2.7, 2.0);
const skyColor = vec3f(0.34, 0.43, 0.56);

fn uvOf(world: vec2f) -> vec2f { return world / arena + 0.5; }
