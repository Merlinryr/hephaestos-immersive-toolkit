@group(0) @binding(0) var<uniform> u: Scene;
@group(0) @binding(1) var hdr: texture_2d<f32>;
@group(0) @binding(2) var linear: sampler;

@fragment fn fs(v: VsOut) -> @location(0) vec4f {
  let light = textureSampleLevel(hdr, linear, v.uv * u.size / vec2f(textureDimensions(hdr)), 0.0).rgb;
  if (u.view > 0.0) { return vec4f(light, 1); }
  let c = agxToneMapLinear(light * u.exposure);
  let punch = max(mix(vec3f(luminance709(c)), c, u.saturation), vec3f(0));
  return vec4f(linearToSrgb(punch) + dither8(v.pos.xy), 1);
}
