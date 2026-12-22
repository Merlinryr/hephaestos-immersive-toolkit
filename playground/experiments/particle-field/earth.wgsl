struct Parallel { count: u32, cuts: array<f32, 63> }
@group(0) @binding(0) var<storage, read> coast: array<vec2f>;
@group(0) @binding(1) var<storage, read_write> rows: array<Parallel>;
@group(0) @binding(2) var<storage, read_write> earth: array<vec4f>;

@compute @workgroup_size(64)
fn parallels(@builtin(global_invocation_id) id: vec3u) {
  let y = (f32(id.x) + 0.5) * 180.0 / f32(arrayLength(&rows)) - 90.0;
  var count = 0u;
  var a = coast[0];
  for (var i = 1u; i < arrayLength(&coast); i++) {
    let b = coast[i];
    if (min(a.y, b.y) >= -90.0 && (a.y > y) != (b.y > y)) {
      rows[id.x].cuts[count] = mix(a.x, b.x, (y - a.y) / (b.y - a.y));
      count++;
    }
    a = b;
  }
  rows[id.x].count = count;
}

fn land(p: vec2f) -> f32 {
  let row = min(u32((p.y + 90.0) / 180.0 * f32(arrayLength(&rows))), arrayLength(&rows) - 1u);
  var inside = false;
  var d = 180.0;
  for (var i = 0u; i < rows[row].count; i++) {
    let dx = rows[row].cuts[i] - p.x;
    inside = inside != (dx > 0.0);
    d = min(d, abs(dx));
  }
  return select(-d, d, inside);
}

@compute @workgroup_size(128)
fn seed(@builtin(global_invocation_id) id: vec3u) {
  var h = hashPcg(id.x + 1u);
  var ll = vec2f(20, 10);
  var edge = 0.0;
  for (var i = 0u; i < 48u; i++) {
    h = hashPcg(h);
    let lon = 360.0 * (hashFloat(h) - 0.5);
    h = hashPcg(h);
    let lat = degrees(asin(2.0 * hashFloat(h) - 1.0));
    let p = vec2f(lon, lat);
    let warp = vec2f(fbm2(p * 0.87, 4), fbm2(p * 0.87 + 45.0, 4)) - 0.469;
    let q = p + warp * 1.55;
    let d = land(q);
    if (d >= 0.0) {
      ll = p;
      let border = min(d * cos(radians(lat)), min(land(q + vec2f(0, 0.48)), land(q - vec2f(0, 0.48))));
      edge = 1.0 - smoothstep(0.0, 0.78, border);
      break;
    }
  }
  let a = radians(ll);
  let normal = vec3f(sin(a.x) * cos(a.y), sin(a.y), cos(a.x) * cos(a.y));
  let ridge = 1.0 - abs(2.0 * fbm3(normal * 13.0, 5) - 0.94);
  let relief = ridge * ridge * ridge;
  earth[id.x] = vec4f(normal * (0.993 + relief * 0.014), edge + relief * 0.4);
}
