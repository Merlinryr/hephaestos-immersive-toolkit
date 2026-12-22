struct Grain { offset: vec4f, sprite: vec4f, emission: vec4f }
struct Scene {
  size: vec2f, time: f32, dt: f32,
  phase: f32, yaw: f32, pitch: f32, aperture: f32,
  cursor: vec2f, speed: vec2f,
  cool: vec3f, bloom: f32,
  warm: vec3f, press: f32,
  light: vec3f, focus: f32,
  lattice: f32, fresnel: f32, stir: f32, exposure: f32,
  fresnelColor: vec3f,
}

const lens = 4.6;
const voxel = 0.08;
const latticeSize = columns * rowsOfLights;

fn globeRadius(aspect: f32) -> f32 {
  return min(0.916 * aspect, 0.808);
}
