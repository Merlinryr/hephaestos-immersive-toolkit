@group(0) @binding(0) var<uniform> u: Scene;
@group(0) @binding(1) var<storage, read> grains: array<Grain>;

struct Varying {
  @builtin(position) position: vec4f,
  @location(0) delta: vec2f,
  @location(1) @interpolate(flat) shape: vec2f,
  @location(2) @interpolate(flat) emission: vec4f,
}

@vertex fn vs(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Varying {
  if (i >= arrayLength(&grains)) {
    let link = i - arrayLength(&grains);
    let index = link / 2u;
    let across = (link & 1u) == 0u;
    let end = index + select(columns, 1u, across);
    let a = grains[index];
    let b = grains[end];
    if ((across && end % columns == 0u) || end >= latticeSize || min(a.sprite.z, b.sprite.z) <= 0.0) {
      return Varying(vec4f(-2, -2, 0, 1), vec2f(0), vec2f(-1), vec4f(0));
    }
    let delta = (b.sprite.xy - a.sprite.xy) * u.size;
    let normal = vec2f(-delta.y, delta.x) / max(length(delta), 0.001);
    let side = f32(v & 2u) - 1.0;
    let pos = mix(a.sprite.xy, b.sprite.xy, f32(v & 1u)) + normal * side * 2.0 / u.size;
    let brightness = (1.0 - smoothstep(0.0, 0.17, u.phase)) * (1.0 - a.sprite.w);
    let ink = min(a.emission.rgb + b.emission.rgb, vec3f(1.0)) * (0.025 * brightness);
    return Varying(vec4f(pos, 0, 1), vec2f(side, 0), vec2f(-1), vec4f(ink, 0));
  }
  let s = grains[i].sprite;
  let corner = vec2f(f32((v << 1u) & 2u), f32(v & 2u)) - 1.0;
  let feather = 0.59 + s.z * 0.29 * s.w;
  let delta = corner * (s.z + feather);
  let squeeze = s.xy * (dot(delta, s.xy) * 0.17 * s.w);
  return Varying(vec4f(s.xy + (delta - squeeze) * 2.0 / u.size, 0.0, 1.0), delta, s.zw, grains[i].emission);
}

@fragment fn fs(in: Varying) -> @location(0) vec4f {
  if (in.shape.x < 0.0) {
    return in.emission * (1.0 - abs(in.delta.x));
  }
  let r = in.shape.x;
  let blur = in.shape.y;
  let q = in.delta / r;
  let d = length(q);
  let edge = 0.59 / r + 0.29 * blur;
  let cover = 1.0 - smoothstep(1.0 - edge, 1.0 + edge, d);
  let key = dot(q, vec2f(-0.65, 0.76));
  let rim = smoothstep(0.58, 0.94, d);
  let spec = max(0.0, 1.0 - 5.2 * dot(q - vec2f(-0.3, 0.35), q - vec2f(-0.3, 0.35)));
  let bead = max(0.0, 0.92 - 0.61 * d) + 1.9 * max(0.0, key) * rim + 2.5 * spec * spec;
  let pupil = 0.74 + rim * (0.32 + 0.76 * key + 0.31 * in.emission.w);
  let fringe = vec3f(1.0, 0.0, -0.5) * key * rim * 0.18;
  return vec4f(in.emission.rgb * cover * (mix(bead, pupil, blur) + fringe), 0.0);
}
