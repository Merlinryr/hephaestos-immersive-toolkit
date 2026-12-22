@group(0) @binding(3) var scene: texture_2d<f32>;
@group(0) @binding(4) var folds: texture_2d<f32>;
@group(0) @binding(5) var film: texture_2d<f32>;
@group(0) @binding(6) var linear: sampler;
@group(0) @binding(7) var clouds: texture_2d<f32>;
@group(0) @binding(8) var depth: texture_depth_2d;

fn environment(r: vec3f, p: vec2f) -> vec3f {
  let above = smoothstep(-0.28, 0.22, r.y);
  let q = vec2f(r.x * 0.99, abs(r.y) * 0.68 - 0.085);
  let sky = textureSampleLevel(clouds, linear, screenUV(q, skyFrame), 0.0).rgb;
  let ground = vec3f(0.029, 0.048, 0.036) * (1.0 + r.y);
  let silver = pow(saturate(dot(r, normalize(vec3f(0.37, 0.57, -0.73)))), 42.0);
  let gold = pow(saturate(dot(r, normalize(vec3f(-0.46, 0.3, -0.78)))), 64.0);
  let rim = pow(saturate(dot(r, light)), 110.0);
  let arc = p.y - 0.26 + 0.089 * sin(4.0 * p.x + 0.08 * u.mutation);
  let lightBand = exp(-arc * arc * 69.0);
  let zenith = smoothstep(-0.26, 0.4, p.y);
  let sheen = vec3f(0.38, 0.48, 0.74) * (0.26 + 1.1 * above) * u.sheen;
  let cloud = mix(ground, sky * vec3f(1.34, 1.26, 1.65) * u.sky, above);
  let caustic = pow(saturate(1.0 - abs(r.y - 0.31) * 1.6), 13.0) * smoothstep(0.1, 0.6, -r.z);
  let pearl = vec3f(0.78, 0.93, 1.0) * caustic * (2.1 + 16.0 * lightBand) * u.sheen;
  return (cloud + sheen + pearl + vec3f(11.3, 16.5, 25.7) * silver * u.silver + vec3f(16.0, 9.9, 7.35) * gold * u.gold
    + vec3f(67, 55, 37) * rim * u.rim) * (0.37 + 0.91 * zenith + 1.25 * lightBand);
}

fn lens(uv: vec2f, shift: vec2f, diopter: f32) -> vec3f {
  let src = textureSampleLevel(scene, linear, uv, 0.0);
  let radius = coc(diopter);
  var color = src.rgb;
  let dispersion = u.dispersion * shift;
  let pixels = radius * u.size.y / abs(u.frame.y);
  if (pixels > 0.58) {
    let blurred = discBlur(scene, linear, uv, radius / u.frame, src.rgb);
    color = mix(color, blurred, smoothstep(0.58, 1.4, pixels));
  } else {
    color.r = textureSampleLevel(scene, linear, uv - dispersion, 0.0).r;
    color.b = textureSampleLevel(scene, linear, uv + dispersion, 0.0).b;
  }
  return color;
}

@fragment fn fs(v: VsOut) -> @location(0) vec4f {
  let p = rayPlane(v.uv);
  let view = normalize(vec3f(p.x, p.y - horizon, focal));
  let blur = filmRadius();
  let coord = (v.uv - 0.5) / filmSpan() + 0.5;
  let offset = blur / (u.frame * filmSpan());
  let du = vec2f(offset.x, 0.0);
  let dv = vec2f(0.0, offset.y);
  let a = textureSampleLevel(folds, linear, coord + du, 0.0);
  let b = textureSampleLevel(folds, linear, coord - du, 0.0);
  let c = textureSampleLevel(folds, linear, coord + dv, 0.0);
  let d = textureSampleLevel(folds, linear, coord - dv, 0.0);
  let unit = vec2f(1, 1.0 / 1024.0) * (restZ * u.scale / (2.0 * blur * u.distance));
  let tilt = vec2f(dot(a.xy-b.xy, unit), dot(c.xy-d.xy, unit));
  let surface = (a + b + c + d) * 0.25;
  let n = normalize(vec3f(rotate(tilt, u.roll), -1));
  let angle = saturate(dot(n, -view));
  let r = filmReflectance(film, linear, surface.z / maxThickness, angle);
  let reflected = environment(reflect(view, n), p);
  let ray = refract(view, n, 1.0 / u.medium);
  let delta = (ray.xy / ray.z - view.xy / view.z) * focal;
  let sceneUV = (v.uv - 0.5) / overscan + 0.5;
  let distance = textureLoad(depth, vec2i(sceneUV * u.size), 0);
  let visible = step(distance * u.distance, 1.0);
  let reflectance = saturate(mix(r.rgb, r.aaa, u.milkiness) * surface.a * u.reflectivity) * visible;
  let shift = rotate(delta, u.roll * vec2f(1,-1)) / (u.frame * overscan)
    * surface.a * saturate(1.0 - u.distance * distance);
  let bend = clamp(shift, vec2f(-u.maxRefraction), vec2f(u.maxRefraction));
  let background = lens(sceneUV + bend, bend, distance);
  return vec4f(mix(background, reflected, reflectance), 1.0);
}
