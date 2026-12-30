@group(0) @binding(0) var<uniform> camera: Camera;
@group(0) @binding(1) var<uniform> u: Scene;
@group(0) @binding(2) var<storage, read> bodies: array<Body>;

const lampColors = array(vec3f(4.0, 1.1, 0.25), vec3f(0.25, 1.4, 4.0), vec3f(3.4, 0.35, 1.7), vec3f(0.35, 3.0, 1.2), vec3f(1.5, 0.6, 4.0));

fn firstLamp() -> u32 { return arrayLength(&bodies) - lampCount; }
fn lampAt(i: u32) -> vec3f { return bodies[firstLamp() + i].center; }

const lampRange = 8.0;
fn lampReaches(ray: vec3f) -> bool { return dot(ray, ray) < lampRange * lampRange; }
fn lampLight(i: u32, ray: vec3f) -> vec3f {
  let d2 = dot(ray, ray);
  let edge = saturate(1.0 - d2 / (lampRange * lampRange));
  return lampColors[i] * u.lamps * 1.6 * edge * edge / (d2 + 0.4);
}

// Soft shadow of the columns and the pill, seen from above.
// shortcut: solids have no top, so a lamp higher than the pill still gives a full shadow; use capsules if lamps go up
fn lampShadow(i: u32, p: vec3f) -> f32 {
  let to = lampAt(i).xz - p.xz;
  let last = firstLamp();
  var lit = 1.0;
  for (var j = firstBlocker; j < last; j++) {
    let body = bodies[j];
    if (body.center.y - body.half.y > p.y + 1.0) { continue; }
    let q = body.center.xz - p.xz;
    let gap = distance(q, to * saturate(dot(q, to) / max(dot(to, to), 1e-4)));
    lit *= smoothstep(0.7, 1.0, gap / body.half.x);
  }
  return lit;
}
