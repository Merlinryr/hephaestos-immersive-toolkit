// A torn, glowing edge crosses the screen and leaves the next style behind it.
@group(0) @binding(0) var a: texture_2d<f32>;
@group(0) @binding(1) var b: texture_2d<f32>;
@group(0) @binding(2) var noiseMap: texture_2d<f32>;
@group(0) @binding(3) var tile: sampler;
@group(0) @binding(4) var<uniform> u: vec4f; // progress, aspect

@fragment fn fs(in: VsOut) -> @location(0) vec4f {
  let px = vec2i(in.pos.xy);
  let p = in.uv * vec2f(u.y, 1.0);
  let torn = noiseTex2(noiseMap, tile, p * 6.0).r * 0.10 + noiseTex2(noiseMap, tile, p * 34.0 + 9.0).g * 0.03;
  let path = in.uv.x + (in.uv.y - 0.5) * 0.25 + torn;
  let d = mix(-0.2, 1.33, u.x) - path;
  let glow = exp(-abs(d) * 90.0) + 0.35 * exp(-abs(d) * 18.0);
  let color = mix(textureLoad(a, px, 0).rgb, textureLoad(b, px, 0).rgb, smoothstep(-0.002, 0.002, d));
  return vec4f(color + vec3f(1.0, 0.78, 0.42) * glow, 1.0);
}
