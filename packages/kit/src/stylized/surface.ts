// Hand-painted surfaces without image textures. Requires `noiseTexture`.
// p: object position plus a random offset per object. Its scale sets the size of the detail.
// edge: 0 on flat faces, 1 on bevels. bevelEdge gets it from the interpolated object normal of a rounded or chamfered box.
// Paint amounts go from 0 (off) to 1. wash: broad color change. wear: light edges. pits: dark holes. bump: normal change.
// paintCover: how much moss, snow or dust covers p. up: world normal y. cover: 0 none, 1 most of the surface.
export const paintedSurface = /* wgsl */ `
struct Paint { wash: f32, wear: f32, pits: f32, bump: f32 }
struct Painted { color: vec3f, normal: vec3f }
fn bevelEdge(n: vec3f) -> f32 {
  let a = abs(normalize(n));
  return smoothstep(0.02, 0.22, 1.0 - max(a.x, max(a.y, a.z)));
}
fn paintSurface(tex: texture_2d<f32>, tile: sampler, base: vec3f, n: vec3f, p: vec3f, edge: f32, paint: Paint) -> Painted {
  let broad = noiseTex3(tex, tile, p * 5.0);
  let mid = noiseTex3(tex, tile, p * 17.0);
  let fine = noiseTex3(tex, tile, p * 52.0);
  var c = base * mix(1.0, (0.80 + 0.36 * broad) * (0.90 + 0.2 * mid), paint.wash);
  c = mix(c, c * vec3f(1.12, 1.0, 0.84), smoothstep(0.4, 0.8, noiseTex3(tex, tile, p * 1.3 + 7.0)) * paint.wash);
  c = mix(c, c * 1.4 + 0.02, saturate(edge * (0.2 + 0.9 * mid) * paint.wear));
  c *= 1.0 - 0.38 * smoothstep(0.70, 0.80, fine * 0.6 + mid * 0.4) * paint.pits;
  let grain = vec3f(mid, fine, noiseTex3(tex, tile, p.zxy * 23.0)) - 0.5;
  return Painted(c, normalize(n + grain * 0.3 * paint.bump));
}
fn paintCover(tex: texture_2d<f32>, tile: sampler, p: vec3f, up: f32, cover: f32) -> f32 {
  let n = noiseTex3(tex, tile, p * 1.7 + 9.0) * 0.6 + noiseTex3(tex, tile, p * 17.0) * 0.2 + saturate(up) * 0.4;
  return smoothstep(1.05 - cover, 1.25 - cover, n);
}
`;
