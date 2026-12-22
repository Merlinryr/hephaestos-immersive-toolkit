@group(0) @binding(0) var<uniform> u: U;

struct Out {
  @builtin(position) clip: vec4f,
  @location(0) p: vec3f,
  @location(1) n: vec3f,
  @location(2) uv: vec2f,
}

fn turn(p: vec3f) -> vec3f {
  let y = vec3f(u.cyaw * p.x + u.syaw * p.z, p.y, u.cyaw * p.z - u.syaw * p.x);
  return vec3f(y.x, u.cpitch * y.y - u.spitch * y.z, u.spitch * y.y + u.cpitch * y.z);
}

// Twist about x, then bend x into a circle. Normals use the inverse transpose of both maps.
@vertex fn bar(@location(0) q: vec4f, @location(1) qn: vec4f, @location(2) uv: vec2f) -> Out {
  let p = unpackBinPosition(q, vec3f(u.minx, u.miny, u.minz), vec3f(u.maxx, u.maxy, u.maxz));
  let s = p.x;
  let k = clamp((s + 0.8) / 1.6, 0.0, 1.0);
  let angle = u.twist * k * k * (3.0 - 2.0 * k);
  let rate = u.twist * 6.0 * k * (1.0 - k) / 1.6;
  let c = cos(angle);
  let d = sin(angle);
  let ab = vec2f(c * p.y - d * p.z, d * p.y + c * p.z);
  let nab = vec2f(c * qn.y - d * qn.z, d * qn.y + c * qn.z);

  let kappa = max(u.bend * 3.14159265, 1e-3);
  let th = kappa * s;
  let T = vec3f(cos(th), sin(th), 0.0);
  let N = vec3f(-sin(th), cos(th), 0.0);
  let h = sin(th * 0.5);
  let middle = (1.0 - sin(kappa) / kappa) / kappa * smoothstep(0.0, 0.1, u.bend);
  let pos = vec3f(sin(th) / kappa, 2.0 * h * h / kappa - middle, 0.0) + N * ab.x + vec3f(0.0, 0.0, ab.y);
  let nx = (qn.x - rate * (ab.x * nab.y - ab.y * nab.x)) / (1.0 - kappa * ab.x);

  var o: Out;
  o.p = turn(pos);
  o.n = turn(T * nx + N * nab.x + vec3f(0.0, 0.0, nab.y));
  o.uv = vec2f(uv.x, uv.y);
  let w = 1.0 - o.p.z * u.size / 3.0;
  o.clip = vec4f(o.p.x * u.size / u.aspect + u.cx * w, o.p.y * u.size + u.cy * w, w - 0.5, w);
  return o;
}

// Planck ratio against 1500 K at three wavelengths. shortcut: 0.42 stands in for eye adaptation, 2.5 for the hue shift a camera exaggerates.
fn glow(kelvin: f32) -> vec3f {
  let x = -14387769.0 / vec3f(610.0, 550.0, 465.0) * (1.0 / max(kelvin, 300.0) - 1.0 / 1500.0);
  return vec3f(1.0, 0.52, 0.09) * exp(x.r * 0.42 + (x - x.r) * 2.5);
}

// Light that reflects off the top and the bottom of an oxide film (n = 2.4) of d nanometres
fn film(d: f32) -> vec3f {
  return 0.55 + 0.45 * cos(4.0 * PI * 2.4 * d / vec3f(610.0, 550.0, 465.0));
}

@fragment fn shade(i: Out) -> @location(0) vec4f {
  // grain runs along the bar; coordinates stay on the metal while it moves
  let g = vec3f(i.uv.x * 34.0, cos(i.uv.y * 6.2831853) * 3.0, sin(i.uv.y * 6.2831853) * 3.0);
  let coarse = fbm3(g, 3u);
  let fine = fbm3(g * vec3f(1.5, 9.0, 9.0), 2u);
  let raw = 1.0 - u.polish;
  let bump = vec3f(fbm3(g + 11.3, 2u), fbm3(g + 27.1, 2u), fbm3(g + 43.7, 2u)) - 0.375;
  let n = normalize(normalize(i.n) + bump * mix(0.08, 0.38, raw));
  let v = normalize(vec3f(0.0, 0.0, 3.0) - i.p * u.size);

  // ends lose heat faster than the middle
  let end = abs(i.uv.x * 2.0 - 1.0);
  let reach = 1.0 - 0.55 * pow(end, 4.0) * smoothstep(0.0, 0.9, 1.0 - u.bend * 0.7);
  let kelvin = 293.0 + u.celsius * reach * mix(0.93, 1.03, coarse);
  let d = u.film * mix(1.0, 0.86 + 0.28 * coarse, 0.5) * (1.0 - 0.18 * end * end);

  let steel = vec3f(0.56, 0.57, 0.58);
  let f0 = steel * mix(1.0, 0.16 + 0.4 * coarse, raw) * film(d) * mix(1.0, 1.35, smoothstep(0.0, 40.0, u.film));
  let rough = clamp(mix(0.2 + 0.1 * fine, 0.42 + 0.35 * coarse, raw), 0.05, 1.0);
  let light = mix(1.0, 0.05, u.night);
  var c = specularEnv(n, v, rough, f0, hash12(i.clip.xy)) * light;
  c += studio(n, 0.7) * vec3f(0.035) * raw * light;
  c += glow(kelvin) * u.emission * mix(1.0, 0.1 + 1.9 * coarse, 0.7 * raw);
  return vec4f(c, 1.0);
}

struct Back { @builtin(position) pos: vec4f, @location(0) ndc: vec2f }
@vertex fn backVs(@builtin(vertex_index) i: u32) -> Back {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)) * 2.0 - 1.0;
  return Back(vec4f(p, 1.0, 1.0), p);
}

@fragment fn back(i: Back) -> @location(0) vec4f {
  let day = mix(vec3f(0.50, 0.525, 0.545), vec3f(0.70, 0.72, 0.735), smoothstep(-1.0, 1.0, i.ndc.y));
  let dark = vec3f(0.0075, 0.008, 0.0095);
  let q = (i.ndc - vec2f(u.cx, u.cy)) * vec2f(u.aspect, 1.0) / u.size;
  let reach = mix(1.0, 0.36, u.bend);
  let s = (q + vec2f(0.0, mix(0.24, 0.52, u.bend))) / vec2f(reach, 0.09);
  let shadow = 0.32 * exp(-dot(s, s) * 1.2);
  let heat = glow(293.0 + u.celsius) * 0.05 * exp(-dot(q / vec2f(reach, 0.6), q / vec2f(reach, 0.6)));
  return vec4f(mix(day * (1.0 - shadow), dark, u.night) + heat * u.night, 1.0);
}
