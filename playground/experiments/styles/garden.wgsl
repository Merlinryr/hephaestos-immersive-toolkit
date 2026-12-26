struct Frame {
  viewProj: mat4x4f,
  lightViewProj: mat4x4f,
  eye: vec4f, // position, time
  sun: vec4f, // direction, world size of a shadow texel
  wind: vec4f, // travel, direction
}
@group(0) @binding(0) var<uniform> u: Frame;
@group(0) @binding(1) var noiseMap: texture_2d<f32>;
@group(0) @binding(2) var tile: sampler;
@group(1) @binding(0) var shadowMap: texture_depth_2d;
@group(1) @binding(1) var compare: sampler_comparison;
@group(1) @binding(2) var point: sampler;
@group(1) @binding(3) var ramp: texture_2d<f32>;
@group(1) @binding(4) var lin: sampler;
@group(1) @binding(5) var push: texture_2d<f32>;

override STYLE: u32 = 0u;
const NATURAL = 0u; const PAINTED = 1u; const CEL = 2u;
const SIDE = 13u; // vertices along a box edge
const GROUND = 7.0; // half size, also the area of the fluid

struct Block {
  @location(0) at: vec4f, // center, corner radius
  @location(1) size: vec4f, // half size, yaw
  @location(2) color: vec4f, // linear, moss
}
struct Out {
  @builtin(position) clip: vec4f,
  @location(0) world: vec3f,
  @location(1) normal: vec3f,
  @location(2) face: vec3f,
  @location(3) local: vec3f,
  @location(4) @interpolate(flat) color: vec4f,
}

// A cube grid with half of its vertices in the rounded corners: a box, a pebble or a sphere
fn solid(i: u32, b: Block) -> Out {
  let quad = i / 6u;
  let c = array(vec2u(0, 0), vec2u(1, 0), vec2u(0, 1), vec2u(0, 1), vec2u(1, 0), vec2u(1, 1))[i % 6u];
  let cells = SIDE - 1u;
  let side = quad / (cells * cells);
  let k = vec2f(vec2u(quad % cells, quad / cells % cells) + c) / f32(cells) * 2.0 - 1.0;
  let s = select(-1.0, 1.0, (side & 1u) == 1u);
  let q = array(vec3f(s, k.x * s, k.y), vec3f(k.y, s, k.x * s), vec3f(k.x * s, k.y, s))[side / 2u];
  let inner = b.size.xyz - b.at.w;
  let a = abs(q);
  let p = sign(q) * mix(inner + (a * 2.0 - 1.0) * b.at.w, a * 2.0 * inner, step(a, vec3f(0.5)));
  let core = clamp(p, -inner, inner);
  let n = normalize(p - core);
  let r = vec2f(cos(b.size.w), sin(b.size.w));
  let local = core + n * b.at.w;
  let turn = mat3x3f(r.x, 0.0, r.y, 0.0, 1.0, 0.0, -r.y, 0.0, r.x);
  let world = b.at.xyz + turn * local;
  return Out(u.viewProj * vec4f(world, 1.0), world, turn * n, n, local + b.at.xyz * 7.3, b.color);
}
@vertex fn blockVS(@builtin(vertex_index) i: u32, b: Block) -> Out { return solid(i, b); }
@vertex fn casterVS(@builtin(vertex_index) i: u32, b: Block) -> @builtin(position) vec4f { return u.lightViewProj * vec4f(solid(i, b).world, 1.0); }

const SUN = vec3f(1.0, 0.86, 0.66) * 3.4;
const SKY = vec3f(0.40, 0.55, 0.85);
const EARTH = vec3f(0.30, 0.27, 0.16);

fn light(p: vec3f, n: vec3f, shade: f32) -> vec3f {
  let l = u.sun.xyz;
  let clear = mix(0.35, 1.0, windClouds(noiseMap, tile, p.xz * 1.5, u.wind.xy));
  if (STYLE == CEL) { return rampLight(ramp, lin, saturate(dot(n, l)) * shade * clear) * 2.4; }
  let ndl = select(saturate(dot(n, l)), wrapLight(dot(n, l), 0.3), STYLE == PAINTED);
  return SUN * ndl * shade * clear + skyLight(n, SKY, EARTH) * 0.75;
}

@fragment fn blockFS(in: Out) -> @location(0) vec4f {
  var n = normalize(in.normal);
  // The bands of the ramp would show the noise of a soft shadow
  let soft = select(320.0, 0.0, STYLE == CEL);
  let shade = shadowPcss(shadowMap, compare, point, u.lightViewProj, in.world, n, u.sun.xyz, u.sun.w, soft, in.clip.xy);
  var color = in.color.rgb;
  if (STYLE == PAINTED) {
    let s = paintSurface(noiseMap, tile, color, n, in.local, bevelEdge(in.face), Paint(1.0, 1.0, 1.0, 1.0));
    let moss = paintCover(noiseMap, tile, in.local, n.y, in.color.a);
    color = mix(s.color, vec3f(0.13, 0.19, 0.03), moss);
    n = s.normal;
  }
  return vec4f(color * light(in.world, n, shade), step(0.01, in.world.y)); // no ink lines on the ground
}

// Centroid: a sliver does not extrapolate its color outside the triangle
struct Blade { @builtin(position) clip: vec4f, @location(0) @interpolate(perspective, centroid) color: vec3f }
@vertex fn grassVS(@builtin(vertex_index) i: u32, @builtin(instance_index) id: u32) -> Blade {
  let r = vec4f(hashFloat(hashPcg(id * 4u)), hashFloat(hashPcg(id * 4u + 1u)), hashFloat(hashPcg(id * 4u + 2u)), hashFloat(hashPcg(id * 4u + 3u)));
  let root = vec3f(r.x * 2.0 - 1.0, 0.0, r.y * 2.0 - 1.0) * (GROUND - 0.1);
  let t = f32(i / 2u) / 3.0;
  // The fluid covers the ground, so its velocity is the push on the grass
  let shove = textureSampleLevel(push, lin, root.xz / GROUND * 0.5 + 0.5, 0.0).xy * 0.05;
  let sway = windGust(noiseMap, tile, root.xz, u.wind.xy, u.wind.zw) + shove / (1.0 + length(shove)) * 1.8;
  let yaw = r.z * 6.2831853;
  let lean = vec2f(cos(yaw), sin(yaw)) * 0.35 + sway;
  let h = mix(0.16, 0.38, r.w) * smoothstep(0.15, 0.45, noiseTex2(noiseMap, tile, root.xz * 0.9 + 40.0).r);
  if (h < 0.03) { return Blade(vec4f(0.0, 0.0, 2.0, 1.0), vec3f(0.0)); }
  let across = vec2f(-sin(yaw), cos(yaw)) * (f32(i & 1u) * 2.0 - 1.0) * select(0.013 * (1.0 - 0.5 * t), 0.0, i == 6u);
  let p = root + vec3f(lean.x * h * t * t + across.x, h * t * (1.0 - 0.25 * min(dot(lean, lean), 2.5) * t), lean.y * h * t * t + across.y);
  let shade = shadowPcf(shadowMap, compare, u.lightViewProj, p, vec3f(0.0, 1.0, 0.0), u.sun.xyz, u.sun.w, 4.0, vec2f(f32(id), 0.0));
  let n = normalize(vec3f(lean.x * 0.4, 1.0, lean.y * 0.4));
  var base = mix(vec3f(0.085, 0.16, 0.035), vec3f(0.21, 0.27, 0.05), r.z) * mix(0.45, 1.35, t);
  if (STYLE == CEL) { base = mix(vec3f(0.10, 0.24, 0.05), vec3f(0.20, 0.38, 0.07), step(0.5, t)); }
  let through = SUN * leafLight(normalize(u.eye.xyz - p), u.sun.xyz) * shade * t * select(0.5, 0.0, STYLE == CEL);
  return Blade(u.viewProj * vec4f(p, 1.0), base * (light(p, n, shade) + through));
}
@fragment fn grassFS(in: Blade) -> @location(0) vec4f { return vec4f(in.color, 0.0); } // alpha 0: no ink lines
