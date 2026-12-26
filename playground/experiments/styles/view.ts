type Vec3 = readonly [number, number, number];
const NEAR = 0.1;
const FAR = 100;

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: Vec3): Vec3 => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };

/** Perspective camera: the matrix, its inverse, and the ground point (y = 0) under a pointer position. */
export function view(eye: Vec3, target: Vec3, fov: number, aspect: number) {
  const f = norm([target[0] - eye[0], target[1] - eye[1], target[2] - eye[2]]);
  const r = norm(cross(f, [0, 1, 0]));
  const u = cross(r, f);
  const sy = Math.tan(fov / 2);
  const sx = sy * aspect;
  const a = FAR / (FAR - NEAR);
  const b = -NEAR * a;
  const e = [-dot(r, eye) / sx, -dot(u, eye) / sy, -dot(f, eye)];
  const column = (i: number) => [r[i] / sx, u[i] / sy, f[i] * a, f[i]];
  return {
    viewProj: new Float32Array([...column(0), ...column(1), ...column(2), e[0], e[1], e[2] * a + b, e[2]]),
    invViewProj: new Float32Array([
      ...r.map((v) => v * sx), 0,
      ...u.map((v) => v * sy), 0,
      ...eye.map((v) => v / b), 1 / b,
      ...f.map((v, i) => v - (eye[i] * a) / b), -a / b,
    ]),
    /** x, y: -1 to 1, y down. */
    ground(x: number, y: number): [number, number] {
      const ray = f.map((v, i) => v + r[i] * x * sx - u[i] * y * sy);
      const t = eye[1] / Math.max(-ray[1], 0.05);
      return [eye[0] + ray[0] * t, eye[2] + ray[2] * t];
    },
  };
}
