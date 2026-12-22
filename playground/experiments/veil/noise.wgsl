@group(0) @binding(0) var field: texture_2d<f32>;
@group(0) @binding(1) var tile: sampler;

fn randomField(p: vec2f) -> vec4f {
  return noiseTex2(field, tile, p);
}
fn volume(p: vec3f) -> f32 {
  return noiseTex3(field, tile, p);
}
