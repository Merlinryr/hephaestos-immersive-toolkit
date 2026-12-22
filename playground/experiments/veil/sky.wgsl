fn cumulus(p: vec3f) -> f32 {
  var q = p;
  var s = 0.0;
  var a = 0.53;
  for (var i = 0; i < 6; i++) {
    s += a * volume(q);
    q = q.zxy * 2.07 + 21.3;
    a *= 0.495;
  }
  return s;
}

fn densityAt(p: vec3f) -> f32 {
  let edge = (p.y - 1.42) * 2.96;
  let hole = p.xz - vec2f(-1.06, 6.28);
  let clearing = exp(-dot(hole * vec2f(1, 0.63), hole * vec2f(1, 0.63)) * 0.58);
  let q = p * vec3f(2.16, 3.19, 2.16) + vec3f(-3.73, 7.6, 8.29);
  let noise = cumulus(q + 0.13 * volume(q * 3.76)) + 0.14 * abs(volume(q * 8.35) - 0.5);
  return max(0.0, noise - 0.398 - edge*edge * 0.24 - clearing * 0.216);
}

fn cloudscape(p: vec2f, ray: vec3f, d: f32, pixel: vec2f) -> vec3f {
  let altitude = max(0.068, ray.y);
  let sunColor = vec3f(1.0, 0.756, 0.485);
  let air = exp(-altitude * 5.3);
  let blue = mix(vec3f(0.066, 0.147, 0.197), vec3f(0.782, 1.0, 1.07), air);
  let corona = sunColor * 0.012 / (0.006 + d*d);
  let clear = blue + corona + sunColor * (4.0 * exp(-d * 18.0) + 115.0 * exp(-d*d * 2600.0));
  let stepSize = 0.73 / (altitude * 44.0);
  var pos = ray * (1.05 / altitude + hash12(pixel) * stepSize);
  var trans = 1.0;
  var color = vec3f(0);
  for (var i = 0; i < 44; i++) {
    let density = densityAt(pos);
    if (density > 0) {
      let extinction = exp(-density * stepSize * 16.0);
      let shadow = 0.082 * densityAt(pos + light * 0.061)
        + 0.21 * densityAt(pos + light * 0.21) + 0.44 * densityAt(pos + light * 0.53);
      let direct = exp(-shadow * 56.0);
      let ambient = mix(vec3f(0.016, 0.029, 0.038), vec3f(0.23, 0.305, 0.335), smoothstep(1.05, 1.8, pos.y));
      let lit = (ambient + (vec3f(0.58, 0.569, 0.469) + corona * 3.8) * direct) * (1.0 - 0.4 * exp(-density * 24.0));
      color += lit * (trans * (1.0 - extinction));
      trans *= extinction;
    }
    if (trans < 0.006) { break; }
    pos += ray * stepSize;
  }
  color += clear * trans;
  let haze = vec3f(0.679, 0.863, 0.986) + corona * 1.38;
  return mix(color, haze, exp(-altitude * 20.0));
}

fn hills(xz: vec2f) -> f32 {
  let z = xz.y;
  let valley = smoothstep(0.03, 0.44, abs(xz.x / z + 0.053 + 0.08*sin(z*0.009)));
  let tree = randomField(xz * 0.28);
  let woods = (0.27 + 0.65 * valley) * (0.65 + 0.5 * randomField(xz * 0.035).x);
  let rise = 0.027 + 0.03 * valley + 0.105 * (fbm2(xz * 0.0048 + 5.37, 6) - 0.415);
  let canopy = woods * (12.0 + 4.1 * tree.y + 2.6 * tree.x + 2.3 * randomField(xz * 1.83).b);
  return max(0.0, (z-204.0) * rise) + canopy * smoothstep(142.0, 213.0, z + tree.w * 32.0);
}

fn foothills(p: vec2f, sky: vec3f, fog: vec3f) -> vec3f {
  let dir = vec2f(p.x / focal, 1.0);
  let slope = (p.y - horizon) / focal;
  var z = 146.0;
  var hit = 0.0;
  for (var i = 0; i < 102; i++) {
    let height = hills(dir * z);
    if (height > slope * z) { hit = z; break; }
    z *= 1.028;
  }
  if (hit == 0.0) { return sky; }
  let xz = dir * hit;
  let h = hills(xz);
  let n = normalize(vec3f(h - hills(xz + vec2f(1, 0)), 1.0, h - hills(xz + vec2f(0, 1))));
  let grove = fbm2(xz * 0.064, 5);
  let lit = saturate(dot(n, light)) * smoothstep(-1.0, 3.0, h - hills(xz + light.xz * 7.0) + 1.5);
  let shade = mix(vec3f(0.011, 0.025, 0.022), vec3f(0.053, 0.092, 0.076), grove);
  let canopy = fbm2(p * vec2f(154, 79), 5);
  let trees = shade * (0.3 + canopy) + vec3f(0.22, 0.185, 0.065) * lit * lit * grove * canopy;
  let bank = fbm2(p * vec2f(7.5, 65.0) + 2.1, 6) * 0.58 + 0.048;
  let haze = 1.0 - exp(-0.0017 * max(0.0, hit - 163.0) - bank * exp(-0.21 * slope * hit));
  let distant = mix(fog, sky, smoothstep(310.0, 940.0, hit));
  return mix(trees, distant, haze);
}

@fragment fn fs(v: VsOut) -> @location(0) vec4f {
  let p = skyFrame.xy + skyFrame.zw * v.uv;
  let ray = normalize(vec3f(p.x, p.y - horizon, focal));
  let d = length(p - sun);
  var color = cloudscape(p, ray, d, v.pos.xy);
  let shafts = fbm2(vec2f(atan2(p.x - sun.x, sun.y - p.y) * 21.0, 0.38), 6);
  let warmth = exp(-d * 2.6);
  let sunlight = vec3f(1.0, 0.72, 0.425);
  let mist = vec3f(0.305, 0.477, 0.534) + sunlight * (0.45 + 0.83 * shafts) * warmth;
  if (p.y < 0.246) { color = foothills(p, color, mist); }
  let haze = exp(-abs(p.y - horizon - 0.019) * 45.0) * fbm2(p * vec2f(3.0, 50.0), 6);
  color = mix(color, mist, 0.23 * haze);
  color += sunlight * warmth * (0.09 + shafts * shafts) * smoothstep(0.08, 0.47, d) * 0.57 * smoothstep(0.03, 0.33, sun.y - p.y);
  color += vec3f(1, 0.82, 0.59) * (0.13 * exp(-d * 4.3) + 1.3 * exp(-d*d * 50.0));
  return vec4f(color, 1);
}
