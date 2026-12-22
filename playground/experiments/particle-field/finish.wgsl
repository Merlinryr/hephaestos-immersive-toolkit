@group(0) @binding(0) var<uniform> u: Scene;
@group(0) @binding(1) var hdr: texture_2d<f32>;
@group(0) @binding(2) var glow: texture_2d<f32>;
@group(0) @binding(3) var linear: sampler;

@fragment fn fs(in: VsOut) -> @location(0) vec4f {
  let aspect = u.size.x / u.size.y;
  let p = (in.uv * 2.0 - 1.0) * vec2f(aspect, -1.0);
  let radius = globeRadius(aspect);
  let q = p / radius * sqrt(1.0 - radius * radius / (lens * lens));
  let k = smoothstep(0.54, 1.0, u.phase);
  let cool = srgbToLinear(u.cool);
  let d = length(q);
  let light = saturate(0.48 - 0.41 * q.x + 0.46 * q.y);
  let aura = exp(-abs(d - 1.0) * 11.0) + 2.0 * exp(-abs(d - 1.0) * 135.0);
  let studio = exp(-0.89 * dot(p + vec2f(0.54,-0.98), p + vec2f(0.54,-0.98)));
  let sky = 0.0015 * vec3f(0.54, 0.81, 1.0) + cool * studio * mix(0.041, 0.009, k);
  let atmosphere = srgbToLinear(u.fresnelColor) * u.fresnel * (0.003 + light * light * 0.033) * aura * k;
  let particles = textureLoad(hdr, vec2i(in.pos.xy), 0).rgb;
  let bloom = textureSampleLevel(glow, linear, in.uv, 0.0).rgb;
  let vignette = 1.0 - 0.75 * smoothstep(0.54, 1.62, length(in.uv * 2.0 - 1.0));
  let falloff = mix(1.0 - 0.84 * smoothstep(0.66, 1.0, in.uv.y), 1.0, k);
  let color = (sky + atmosphere + particles + bloom * u.bloom) * vignette * falloff * u.exposure;
  return vec4f(linearToSrgb(1.0 - exp(-max(color, vec3f(0)))) + dither8(in.pos.xy), 1.0);
}
