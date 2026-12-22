const PI = 3.14159265;
const SAMPLES = 48u;

fn fresnel(f0: vec3f, voh: f32) -> vec3f {
  return f0 + (1.0 - f0) * pow(1.0 - voh, 5.0);
}

fn smithG1(x: f32, k: f32) -> f32 {
  return x / (x * (1.0 - k) + k);
}

fn hammersley(i: u32, n: u32) -> vec2f {
  return vec2f(f32(i) / f32(n), f32(reverseBits(i)) * 2.3283064365386963e-10);
}

fn ggxHalf(xi: vec2f, a: f32, n: vec3f) -> vec3f {
  let phi = 2.0 * PI * xi.x;
  let ct = sqrt((1.0 - xi.y) / (1.0 + (a * a - 1.0) * xi.y));
  let st = sqrt(1.0 - ct * ct);
  let tx = normalize(cross(select(vec3f(1, 0, 0), vec3f(0, 0, 1), abs(n.z) < 0.999), n));
  return normalize(tx * st * cos(phi) + cross(n, tx) * st * sin(phi) + n * ct);
}

// GGX importance-sampled studio reflection (split-sum free); jitter in [0,1) decorrelates pixels
fn specularEnv(n: vec3f, v: vec3f, rough: f32, f0: vec3f, jitter: f32) -> vec3f {
  let a = max(rough * rough, 0.002);
  let k = a * 0.5;
  let nov = max(dot(n, v), 1e-4);
  var acc = vec3f(0);
  for (var i = 0u; i < SAMPLES; i++) {
    var xi = hammersley(i, SAMPLES);
    xi.x = fract(xi.x + jitter);
    let h = ggxHalf(xi, a, n);
    let l = 2.0 * dot(v, h) * h - v;
    let nol = saturate(dot(n, l));
    if (nol > 0.0) {
      let voh = saturate(dot(v, h));
      let g = smithG1(nol, k) * smithG1(nov, k);
      acc += studio(l, 0.02 + a) * fresnel(f0, voh) * (g * voh / (max(dot(n, h), 1e-4) * nov));
    }
  }
  return acc / f32(SAMPLES);
}
