// Height, slope and horizon-based ambient occlusion from the full-precision height.
@group(0) @binding(0) var source: texture_2d<f32>;

fn at(p: vec2i) -> f32 {
  return textureLoad(source, p & (vec2i(textureDimensions(source)) - 1), 0).r;
}
struct Relief { @location(0) height: vec4f, @location(1) slope: vec4f, @location(2) ao: vec4f }
@fragment fn fs(v: VsOut) -> Relief {
  let p = vec2i(v.pos.xy);
  let h = at(p);
  let texel = tile / f32(textureDimensions(source).x);
  // uv.y points up, rows go down
  let slope = vec2f(at(p + vec2i(1, 0)) - at(p - vec2i(1, 0)), at(p - vec2i(0, 1)) - at(p + vec2i(0, 1))) / (2.0 * texel);
  var ao = 0.0;
  for (var i = 0; i < 8; i++) {
    let a = (f32(i) + hash12(v.pos.xy)) * 0.7853982;
    var horizon = 0.0;
    var r = 3.0;
    for (var j = 0; j < 7; j++) {
      horizon = max(horizon, (at(p + vec2i(r * vec2f(cos(a), sin(a)))) - h) * aoDepth / (r * texel));
      r *= 1.9;
    }
    ao += 1.0 - horizon / sqrt(1.0 + horizon * horizon);
  }
  return Relief(vec4f(h), vec4f(slope, 0, 0), vec4f(ao / 8.0));
}

// Peak pyramid. A texel holds the maximum over itself and its 8 neighbours,
// so a ray above it is free for one whole cell in every direction.
@fragment fn base(v: VsOut) -> @location(0) vec4f {
  let p = vec2i(v.pos.xy);
  var top = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { top = max(top, at(p + vec2i(x, y))); } }
  return vec4f(top);
}
@fragment fn up(v: VsOut) -> @location(0) vec4f {
  let p = vec2i(v.pos.xy) * 2;
  return vec4f(max(max(at(p - 1), at(p + 2)), max(at(p + vec2i(-1, 2)), at(p + vec2i(2, -1)))));
}
