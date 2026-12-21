struct Material { albedo: vec3f, rough: f32, metal: f32 }

fn material(id: f32, p: vec3f) -> Material {
  if (id < 0.5) { return Material(vec3f(0.8, 0.3, 0.18), 0.3, 0.0); }
  return Material(vec3f(0.55), 0.85, 0.0);
}
