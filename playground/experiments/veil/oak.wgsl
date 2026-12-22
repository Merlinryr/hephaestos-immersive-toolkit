@group(0) @binding(0) var<uniform> lightVP: mat4x4f;
@group(0) @binding(1) var shadow: texture_depth_2d;
@group(0) @binding(2) var cmp: sampler_comparison;

struct Vertex {
  @location(0) p: vec3f,
  @location(1) n: vec3f,
  @location(2) uv: vec2f,
}
struct Varyings {
  @builtin(position) pos: vec4f,
  @location(0) p: vec3f,
  @location(1) normal: vec3f,
  @location(2) uv: vec2f,
}
fn leafGeometry(cluster: Vertex, vertex: u32, instance: u32) -> Vertex {
  let index = vec2f(f32(vertex / 12u), f32(instance));
  let a = hash22(index);
  let b = hash22(index + 199.0);
  let c = hash22(index + 871.0);
  let offset = vec3f(a - 0.5, b.x - 0.5) * vec3f(2.4, 1.16, 1.91);
  let center = cluster.p + cluster.uv.x * (offset + 0.16 * cluster.n) * (0.25 + 0.75 * b.y);
  let axis = normalize(vec3f(c * 2.0 - vec2f(0.54, 1.19), b.y - 0.45));
  let side = normalize(cross(axis, vec3f(b.x, c.y, a.y) - 0.5));
  let n = cross(axis, side);
  let shape = array<vec2f, 6>(vec2f(-1,0), vec2f(-0.49,-0.43), vec2f(0.27,-0.39),
    vec2f(1,0), vec2f(0.28,0.42), vec2f(-0.5,0.46));
  let order = array<u32, 12>(0,1,5, 1,2,5, 5,2,4, 2,3,4);
  let uv = shape[order[vertex % 12u]];
  let p = center + (axis * uv.x + side * uv.y + n * (uv.x * uv.x * 0.24)) * (0.022 + 0.041 * c.x);
  return Vertex(p, n - axis * (0.42 * uv.x), vec2f(-cluster.uv.y - 1.0, -1.0 - b.x + 0.46 * (cluster.uv.y + 1.0)));
}
@vertex fn caster(v: Vertex, @builtin(vertex_index) id: u32, @builtin(instance_index) i: u32) -> @builtin(position) vec4f {
  var p = v.p;
  if (v.uv.y < 0.0) { p = leafGeometry(v, id, i).p; }
  return lightVP * vec4f(p, 1);
}
@vertex fn vs(input: Vertex, @builtin(vertex_index) id: u32, @builtin(instance_index) i: u32) -> Varyings {
  var v = input;
  if (v.uv.y < 0.0) { v = leafGeometry(input, id, i); }
  let world = v.p + oak;
  let uv = screenUV(project(world), treeFrame);
  let clip = vec4f((uv * 2.0 - 1.0) * vec2f(1, -1), 1.0 - 5.0 / world.z, 1);
  return Varyings(clip * world.z, v.p, v.n, v.uv);
}

fn bark(p: vec3f, uv: vec2f, n: vec3f) -> vec3f {
  let q = uv * vec2f(11.0, 3.6);
  let warp = vec2f(fbm2(q * 0.4, 5), fbm2(q * 0.61 + 9.0, 4));
  let rings = q + vec2f(2.4, 1.5) * warp + 0.16 * noise2(q * 2.8);
  var d = vec2f(8);
  var tone = 0.0;
  for (var j = -1; j <= 1; j++) {
    for (var i = -1; i <= 1; i++) {
      let cell = vec2f(f32(i), f32(j));
      let h = hash22(floor(rings) + cell);
      let v = cell + h - fract(rings);
      let r = dot(v, v);
      if (r < d.x) { tone = h.x; }
      d = vec2f(min(d.x, r), min(d.y, max(d.x, r)));
    }
  }
  let grain = fbm2(rings * vec2f(2.3, 0.93), 4);
  let split = smoothstep(0.0, 0.16, d.y - d.x) * smoothstep(0.24, 0.52, grain);
  let pores = noise3(p * 89.0);
  let wood = mix(vec3f(0.036, 0.022, 0.014), vec3f(0.275, 0.214, 0.15), split * (0.32 + tone * 0.52));
  let lichen = fbm3(p * 3.8, 6);
  let moss = smoothstep(0.51, 0.67, lichen + n.y * 0.16 - p.y * 0.009 + 0.09 * pores);
  let coat = mix(vec3f(0.043, 0.071, 0.023), vec3f(0.228, 0.244, 0.14), smoothstep(0.49, 0.74, grain));
  return mix(wood, coat, moss) * (0.42 + 0.53 * pores + 0.67 * grain);
}

@fragment fn fs(v: Varyings) -> @location(0) vec4f {
  let n = normalize(v.normal);
  let leaf = v.uv.y < 0.0;
  let nl = dot(n, light);
  let sunlit = shadowPcf(shadow, cmp, lightVP, v.p, select(n, light, leaf), light, 0.0098, 2.2, v.pos.xy);
  let sky = 0.22 + 0.58 * saturate(0.5 + n.y * 0.5) + 0.32 * smoothstep(3.0, 9.0, v.p.y);
  let fill = vec3f(0.43, 0.52, 0.6) * sky * (0.68 + 0.32 * sunlit);
  let beam = vec3f(4.95, 3.9, 2.46) * sunlit;
  var c: vec3f;
  if (leaf) {
    let gold = smoothstep(1.65, 2.49, -v.uv.y);
    let pigment = mix(vec3f(0.042, 0.077, 0.021), vec3f(0.278, 0.137, 0.035), gold);
    c = pigment * (fill + beam * (0.27 + 0.73 * abs(nl))) * (0.48 + v.uv.x);
    c += pow(abs(dot(n, normalize(light - vec3f(0, 0, 1)))), 38.0) * beam * 0.24;
  } else {
    let side = saturate(dot(n, normalize(vec3f(-0.92, 0.4, -0.15))));
    let bounce = vec3f(0.47, 0.37, 0.23) * side * (0.68 + 0.4 * noise3(v.p * 3.8));
    c = bark(v.p, v.uv, n) * (fill + bounce + beam * saturate(nl));
    c += beam * pow(saturate(0.13 + n.z * 0.95), 5.0) * 0.06;
  }
  let haze = vec3f(0.014, 0.021, 0.024) * (0.94 + v.p.z * 0.096);
  return vec4f((c + haze) * 0.5, 1);
}
