override TONEMAP: u32 = 0u;
@group(0) @binding(1) var hdr: texture_2d<f32>;

@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let c = textureLoad(hdr, vec2i(p.xy), 0).rgb * u.exposure;
  var m: vec3f;
  if (TONEMAP == 1u) { m = pbrNeutralToneMap(c); } else { m = agxToneMapLinear(c); }
  return vec4f(linearToSrgb(m) + (hash12(p.xy) - 0.5) / 255.0, 1.0);
}
