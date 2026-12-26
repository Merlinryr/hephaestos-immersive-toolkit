struct Hit { t: f32, found: bool }
var<private> taken: f32; // steps of this pixel, for the step count view

// SilPOM: march the world ray through the shell. A ray that leaves the shell hits nothing, which cuts the silhouette.
// Each skip stays inside a cylinder that the peak pyramid proves empty.
// finest: the last pyramid level. Closer to the relief, the ray steps half a texel of that level.
fn march(ro: vec3f, rd: vec3f, limits: vec2f, finest: f32) -> Hit {
  let least = 0.5 * exp2(finest) * texel;
  var t = max(limits.x, 0.0);
  var before = t;
  var level = max(5.0, finest);
  let most = select(i32(u.maxSteps), 20000, reference);
  for (var i = 0; i < most; i++) {
    taken += 1.0;
    if (t > limits.y) { return Hit(t, false); }
    let c = chart(ro + rd * t);
    let fall = -dot(rd, c.n);
    if (c.d > 0.0) {
      if (fall <= 0.0) { return Hit(t, false); }
      before = t;
      t += max(c.d, least);
      continue;
    }
    let h = 1.0 + c.d / u.depth;
    if (!reference) {
      var top = peakAt(c.uv, level);
      while (h <= top && level > finest) { level -= 1.0; top = peakAt(c.uv, level); }
      if (h > top) {
        let cell = (0.99 * exp2(level) - 0.5) * texel; // 1 % for the sampler precision
        let angle = cell / c.curve;
        var reach = min(c.radius * angle / (1.0 + angle), c.seam);
        if (u.body.w == 0.0) { reach = min(reach, cell * (1.0 - u.depth)); }
        let drop = select(1e9, (h - top) * u.depth / fall, fall > 0.0);
        before = t;
        t += max(min(reach, drop), least);
        level = min(level + select(0.0, 2.0, reach < drop), topLevel);
        continue;
      }
    }
    if (h <= heightAt(c.uv)) {
      for (var j = 0; j < 5; j++) {
        let mid = 0.5 * (before + t);
        let m = chart(ro + rd * mid);
        if (1.0 + m.d / u.depth > heightAt(m.uv)) { before = mid; } else { t = mid; }
      }
      return Hit(t, true);
    }
    before = t;
    t += least;
  }
  return Hit(t, true);
}

// The smooth top of the shell: the mesh that regular POM starts from.
fn surface(ro: vec3f, rd: vec3f, limits: vec2f) -> Hit {
  var t = limits.x;
  if (u.body.w == 0.0) { return Hit(t, true); }
  for (var i = 0; i < 96; i++) {
    let d = chart(ro + rd * t).d;
    if (d < 2e-4) { return Hit(t, true); }
    t += d;
    if (t > limits.y) { break; }
  }
  return Hit(t, false);
}

// Regular POM (Tatarchuk 2006): linear search in a flat tangent plane, then one secant step. Returns uv and height.
fn parallax(c: Chart, view: vec3f) -> vec3f {
  let steps = ceil(mix(u.pomSteps.y, u.pomSteps.x, view.z));
  let shift = -view.xy / max(view.z, 0.04) * u.depth / (tile * c.scale);
  var last = 1.0 - heightAt(c.uv);
  for (var i = 1.0; i <= steps; i += 1.0) {
    taken += 1.0;
    let k = i / steps;
    let gap = 1.0 - k - heightAt(c.uv + shift * k);
    if (gap <= 0.0) {
      let hit = k - gap / (gap - last) / steps;
      return vec3f(c.uv + shift * hit, 1.0 - hit);
    }
    last = gap;
  }
  return vec3f(c.uv + shift, 0.0);
}
fn parallaxShadow(c: Chart, hit: vec3f, light: vec3f, jitter: f32) -> f32 {
  if (light.z <= 0.0) { return 0.0; }
  let shift = light.xy / max(light.z, 0.04) * u.depth / (tile * c.scale);
  for (var i = 0.0; i < u.pomShadowSteps; i += 1.0) {
    taken += 1.0;
    let k = (1.0 - hit.z) * (i + jitter) / u.pomShadowSteps;
    if (heightAt(hit.xy + shift * k) > hit.z + k + 0.01) { return 0.0; }
  }
  return 1.0;
}
