struct Mote {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
  @location(1) radiance: vec3f,
}

@vertex fn seed(@builtin(vertex_index) vertex: u32, @builtin(instance_index) i: u32) -> Mote {
  let r = hash22(vec2f(f32(i), 66.0));
  let b = hash22(vec2f(f32(i), 381.0));
  let f = hash22(vec2f(f32(i), 9.0));
  let age = fract(b.y + u.wind * (0.084 + r.y * 0.044));
  let z = 2.27 + 28.0 * r.x*r.x;
  let x = (f.x - 0.5) * z * 1.36 + (age - 0.5) * 5.1;
  let gust = air(vec2f(x, z));
  let phase = r.y * 132.0 + u.wind * 2.41;
  let y = 0.46 + pow(b.x, 3.8) * (1.0 + 0.295 * z) + 0.41 * (1.0 - age) + 0.085 * sin(phase);
  let world = vec3f(x + 0.48 * gust.x, y + gust.y * 0.26, z + 0.14 * sin(phase * 0.6));
  let d = 1.0 / world.z;
  let corner = vec2f(f32(vertex & 1u), f32(vertex >> 1u)) * 2.0 - 1.0;
  let size = (0.00085 + 0.0025 * f.y*f.y) * d * focal;
  let blur = coc(d);
  let radius = max(1.03 / u.size.y, size + blur);
  let uv = (projectUV(world) - 0.5 + corner * radius / u.frame) / overscan;
  let fade = smoothstep(0.0, 0.13, min(age, 1.0 - age));
  let scattering = 0.14 + 2.8 * pow(saturate(dot(normalize(world - vec3f(0, eye, 0)), light)), 23.0);
  let flicker = 0.11 + 0.89 * pow(0.5 + 0.5*cos(phase * 0.72), 5.0);
  let flux = 4.8 * scattering * fade * flicker * size*size / (radius*radius);
  let tint = mix(vec3f(1, 0.72, 0.38), vec3f(0.76, 0.93, 1), f.y * f.y);
  return Mote(vec4f(uv * vec2f(2,-2), d, 1), corner, tint * flux);
}

@fragment fn pollen(v: Mote) -> @location(0) vec4f {
  let r2 = dot(v.uv, v.uv);
  return vec4f(v.radiance * (1.0 - smoothstep(0.21, 0.99, r2)), 0);
}
