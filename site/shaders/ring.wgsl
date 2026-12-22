@group(0) @binding(0) var<uniform> u: U;

struct Out {
  @builtin(position) clip: vec4f,
  @location(0) p: vec3f,
  @location(1) n: vec3f,
  @location(2) metal: vec3f,
}

fn turn(p: vec3f) -> vec3f {
  let y = vec3f(u.cyaw * p.x + u.syaw * p.z, p.y, u.cyaw * p.z - u.syaw * p.x);
  return vec3f(y.x, u.cpitch * y.y - u.spitch * y.z, u.spitch * y.y + u.cpitch * y.z);
}

@vertex fn ring(@location(0) q: vec4f, @location(1) n: vec4f) -> Out {
  var o: Out;
  o.metal = unpackBinPosition(q, vec3f(u.minx, u.miny, u.minz), vec3f(u.maxx, u.maxy, u.maxz));
  o.p = turn(o.metal);
  o.n = turn(n.xyz);
  let w = 1.0 - o.p.z * u.size / 3.0;
  o.clip = vec4f(o.p.x * u.size / u.aspect + u.cx * w, o.p.y * u.size + u.cy * w, w - 0.5, w);
  return o;
}

// Planck ratio against 1500 K at three wavelengths. shortcut: 0.42 stands in for eye adaptation, 2.5 for the hue shift a camera exaggerates.
fn glow(kelvin: f32) -> vec3f {
  let x = -14387769.0 / vec3f(610.0, 550.0, 465.0) * (1.0 / max(kelvin, 300.0) - 1.0 / 1500.0);
  return vec3f(1.0, 0.52, 0.09) * exp(x.r * 0.42 + (x - x.r) * 2.5);
}

@fragment fn shade(i: Out) -> @location(0) vec4f {
  let g = i.metal * 13.0;
  let coarse = fbm3(g, 3u);
  let fine = fbm3(g * 5.0, 2u);
  let bump = vec3f(fbm3(g + 11.3, 2u), fbm3(g + 27.1, 2u), fbm3(g + 43.7, 2u)) - 0.375;
  let n = normalize(normalize(i.n) + bump * 0.16);
  let v = normalize(vec3f(0.0, 0.0, 3.0) - i.p * u.size);

  // the quench front: steel above it, heat below it
  let cold = smoothstep(u.front - 0.16, u.front + 0.14, i.metal.y + (coarse - 0.4) * 0.12);
  let kelvin = 293.0 + mix(1010.0, 60.0, cold) * mix(0.94, 1.03, coarse);

  let f0 = vec3f(0.56, 0.57, 0.58) * (0.55 + 0.6 * coarse);
  let rough = clamp(0.27 + 0.2 * coarse + 0.1 * fine, 0.05, 1.0);
  var c = specularEnv(n, v, rough, f0, hash12(i.clip.xy)) * mix(0.035, 0.6, cold);
  // edge falloff keeps the faces readable while they glow
  c += glow(kelvin) * u.emission * (0.35 + 1.3 * coarse) * mix(0.45, 1.0, max(dot(n, v), 0.0));
  return vec4f(c, 1.0);
}

struct Back { @builtin(position) pos: vec4f, @location(0) ndc: vec2f }
@vertex fn backVs(@builtin(vertex_index) i: u32) -> Back {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0;
  return Back(vec4f(p, 1.0, 1.0), p);
}

@fragment fn back(i: Back) -> @location(0) vec4f {
  let q = (i.ndc - vec2f(u.cx, u.cy)) * vec2f(u.aspect, 1.0) / u.size;
  let hot = smoothstep(-0.5, 0.1, u.front);
  let d = q + vec2f(0.0, 0.2);
  return vec4f(vec3f(0.0075, 0.0065, 0.006) + vec3f(0.022, 0.006, 0.0015) * hot * exp(-dot(d, d) * 5.0), 1.0);
}
