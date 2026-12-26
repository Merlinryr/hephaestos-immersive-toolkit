type Vec3 = readonly [number, number, number];

export interface DepthParams { depth: GPUTextureView; invViewProj: Float32Array; camera: Vec3 }

// Internal: shared by the passes that read depth. Their shaders declare `depth: texture_depth_2d`.
export const multisample = (code: string, on: boolean) =>
  on ? code.replace("depth: texture_depth_2d", "depth: texture_depth_multisampled_2d") : code;

export const VIEW_FLOATS = 24;
export const depthView = /* wgsl */ `
struct View { invViewProj: mat4x4f, camera: vec4f, axis: vec4f }
fn worldAt(view: View, uv: vec2f, z: f32) -> vec3f {
  let w = view.invViewProj * vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, z, 1.0);
  return w.xyz / select(w.w, 1e-6, abs(w.w) < 1e-6);
}
fn viewDepth(view: View, p: vec3f) -> f32 { return clamp(dot(p - view.camera.xyz, view.axis.xyz), 1e-4, 6e4); }
fn pixelNoise(p: vec2f) -> f32 { return fract(52.9829189 * fract(dot(p, vec2f(0.06711056, 0.00583715)))); }
`;

export function setView(data: Float32Array, { invViewProj: m, camera }: DepthParams) {
  const w = m[11] * 0.5 + m[15];
  const axis = camera.map((c, i) => (m[8 + i] * 0.5 + m[12 + i]) / w - c);
  const l = Math.hypot(...axis) || 1;
  data.set(m, 0);
  data.set([...camera, 0, ...axis.map((v) => v / l), 0], 16);
}
