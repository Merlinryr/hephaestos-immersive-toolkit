@group(0) @binding(3) var wake: texture_2d<f32>;
@group(0) @binding(4) var linear: sampler;

fn flow(p: vec2f) -> vec4f {
  return noiseTexSmooth(field, p);
}

fn swirl(p: vec2f, vortex: vec4f, churn: f32) -> vec2f {
  let d = p - vortex.xy;
  let a = (vortex.w + u.churn * churn) * exp(-dot(d, d) / (vortex.z * vortex.z));
  return vortex.xy + rotate(d, vec2f(cos(a), sin(a)));
}

@fragment fn fs(v: VsOut) -> @location(0) vec4f {
  let t = u.mutation;
  let turn = radians(u.rotation);
  let screen = (v.uv - 0.5) * filmSpan() + 0.5;
  let uv = screen - u.distortion * textureSampleLevel(wake, linear, screen, 0.0).xy;
  let plane = rayPlane(uv) * (u.distance / restZ) + (u.shift - u.position) * (focal / restZ);
  let p = rotate(plane, vec2f(cos(turn), -sin(turn))) / u.scale;
  let current = flow(rotate(p, vec2f(0.8, 0.6)) * vec2f(3.21, 2.4) + vec2f(0.043, -0.084) * t + 5.38);
  let crest = p.y - 0.278 + 0.11 * (current.z - 0.5) + 0.05 * cos(p.x * 5.2 + t * 0.12);
  let cap = exp(-crest*crest * 71.0);
  var q = p + (current.xz - 0.5) * u.warp * vec2f(0.16, 0.115);
  let eddy = flow(q * vec2f(16.0, 9.0) + vec2f(0.061, 0.104) * t + 3.85);
  q += cap * (eddy.xy - 0.5) * u.warp * vec2f(0.038, 0.076);
  q = swirl(q, u.vortexA, 0.68 * sin(t * 0.28));
  q = swirl(q, u.vortexB, 0.63 * cos(t * 0.34));
  q = swirl(q, u.vortexC, 0.73 * sin(t * 0.23));
  let bend = flow(rotate(q, vec2f(0.927, -0.375)) * vec2f(7.5, 6.0) + vec2f(-0.035, 0.087) * t + 16.7);
  q += (bend.xy - 0.5) * u.warp * vec2f(0.094, 0.075);
  let split = flow(rotate(q, vec2f(0.618, 0.786)) * vec2f(15.7, 11.46) + vec2f(0.091, 0.056) * t + 11.8);
  q += (split.xy - 0.5) * u.warp * vec2f(0.032, 0.041);
  let lace = flow(q * vec2f(38.1, 23.8) - vec2f(-0.035, 0.173) * t + 42.0);
  q += (lace.xy - 0.5) * u.warp * (0.008 + cap * 0.013);
  let pool = flow(q * vec2f(15.0, 3.28) - vec2f(0.039, 0.071) * t);
  q.x += (pool.z - 0.5) * u.warp * 0.016;
  let ribs = flow(q * vec2f(49.0, 5.1) - vec2f(0.07, 0.17) * t + 8.723);
  q += (ribs.zy - 0.5) * u.warp * vec2f(0.0048, 0.016);
  let veins = flow(q * vec2f(133.0, 10.36) + vec2f(-0.062, 0.18) * t);
  let ripple = flow(q * vec2f(298.0, 38.5) + 52.3 - vec2f(0.059, 0.21) * t);
  let height = u.reliefBroad * (0.084 * (current.z - 0.5) + 0.041 * (bend.w - 0.5))
    + u.reliefMedium * (0.019 * (pool.y - 0.5) + 0.0072 * split.w)
    + u.reliefFine * (0.0044 * ribs.z + 0.00186 * veins.w + 0.00035 * ripple.x + (0.00145 + 0.003 * cap) * lace.w);
  let thickness = u.thickness + u.variation * (206.0 * (current.x - 0.5) + 168.0 * (bend.b - 0.5)
    + 136.0 * (pool.y - 0.5) + 66.0 * (ribs.x - 0.5) + 34.0 * (veins.z - 0.5) + 36.0 * (lace.w - 0.5) + 11.0 * ripple.w);
  let d = (p - u.opening) * u.openingStretch;
  let drift = u.raggedness * ((current.w - 0.49) * 0.18 + (bend.z - 0.5) * 0.098);
  let window = smoothstep(u.openingEdge.x, u.openingEdge.y, length(d) + drift * 0.66);
  let curtain = smoothstep(u.hem.x, u.hem.y, p.y + drift * 0.9 + u.raggedness * (pool.y - 0.5) * 0.1);
  let sides = 1.0 - smoothstep(0.56, 0.95, abs(p.x + drift));
  let edge = mix(u.openingFilm, 1.0, window) * (0.074 + 0.926 * sides) * (1.0 - smoothstep(0.3, 0.58, p.y + drift));
  let strength = curtain * edge * (0.355 + 0.65 * pool.b + 0.18 * ribs.w + 0.46 * cap);
  let hi = quantizeToF16(height);
  return vec4f(hi, (height - hi) * 1024.0, thickness, saturate(strength) * u.strength);
}
