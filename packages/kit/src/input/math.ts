export type Vec3 = [number, number, number];

export const damp = (current: number, target: number, lambda: number, dt: number) =>
  target + (current - target) * Math.exp(-lambda * dt);

export const smoothVelocity = (v: number, delta: number, dt: number, lambda: number) =>
  damp(v, dt > 0 ? delta / dt : 0, lambda, dt);

export const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

export const normalize = (px: number, size: number) => (size > 0 ? (px / size) * 2 - 1 : 0);

const PITCH = Math.PI / 2 - 0.01;

export const orbitAngles = (yaw: number, pitch: number, dx: number, dy: number, sens: number) => ({
  yaw: yaw - dx * sens,
  pitch: clamp(pitch + dy * sens, -PITCH, PITCH),
});

export const orbitEye = (target: Vec3, yaw: number, pitch: number, distance: number): Vec3 => [
  target[0] + distance * Math.cos(pitch) * Math.sin(yaw),
  target[1] + distance * Math.sin(pitch),
  target[2] + distance * Math.cos(pitch) * Math.cos(yaw),
];

export const parallaxEye = (base: Vec3, nx: number, ny: number, amount: number): Vec3 => [
  base[0] + nx * amount,
  base[1] - ny * amount,
  base[2],
];
