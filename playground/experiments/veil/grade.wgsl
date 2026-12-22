@group(0) @binding(3) var hdr: texture_2d<f32>;
@group(0) @binding(4) var glow: texture_2d<f32>;
@group(0) @binding(5) var linear: sampler;

@fragment fn fs(v: VsOut) -> @location(0) vec4f {
  let p = v.uv * 2.0 - 1.0;
  let vignette = 1.0 - u.vignette * smoothstep(0.09, 1.82, dot(p, p));
  let scene = textureLoad(hdr, vec2i(v.pos.xy), 0).rgb;
  let bloom = textureSampleLevel(glow, linear, v.uv, 0.0).rgb;
  let radiance = (scene + u.bloom * bloom) * u.exposure * vignette;
  let c = agxToneMapLinear(radiance);
  let luma = luminance709(c);
  let tint = mix(vec3f(0.87, 1.065, 1.055), vec3f(1.065, 1.01, 0.946), smoothstep(0.02, 0.77, luma));
  let grade = mix(vec3f(luma), c, u.saturation) * tint;
  let srgb = linearToSrgb(max((grade - 0.009) * 1.036, vec3f(0.0033)));
  let grain = (hash12(v.pos.xy + floor(u.time * 24.0) * 37.0) - 0.5) * u.grain;
  return vec4f(srgb + grain + dither8(v.pos.xy), 1.0);
}
