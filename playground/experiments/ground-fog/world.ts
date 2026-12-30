import { clamp, damp, type Vec3 } from "hephaestos-core/input";

export const arena = 24; // side of the floor between the walls, and of the fog simulation
export const pill = { radius: 0.4, half: 0.9 };
const speeds = { walk: 3, run: 7 };
const jumpSpeed = 6;
const gravity = 16;
const wall = { half: 0.25, height: 3 };

export const kinds = { box: 0, column: 1, pill: 2, lamp: 3 };
export const lampCount = 5;
interface Body { kind: number; center: Vec3; half: Vec3 }
const column = (x: number, z: number, radius = 0.6): Body => ({ kind: kinds.column, center: [x, 2, z], half: [radius, 2, radius] });
const side = arena / 2 + wall.half;
const walls = [[side, 0], [-side, 0], [0, side], [0, -side]].map(([x, z]): Body => ({
  kind: kinds.box, center: [x, wall.height / 2, z],
  half: [x ? wall.half : side + wall.half, wall.height / 2, z ? wall.half : side + wall.half],
}));
export const columns = [column(-5, -5), column(5, -5), column(-5, 1), column(5, 1), column(0, -8, 0.9)];

export const firstBlocker = 1 + walls.length;

// Two lamps turn inside the columns, three turn the other way outside them.
const lamp = (i: number, turn: number): Body => {
  const inner = i < 2;
  const angle = inner ? turn + i * Math.PI : i * Math.PI * 2 / 3 - turn * 0.6;
  const radius = inner ? 3 : 9.8;
  return { kind: kinds.lamp, center: [Math.sin(angle) * radius, 1.1 + 0.25 * Math.sin(turn * 2 + i), Math.cos(angle) * radius], half: [0.12, 0.12, 0.12] };
};

/** Floor and walls, then what stops the light of a lamp: columns and player. The lamps are last. turn: angle of the lamps in radians. */
export const packBodies = ([x, y, z]: Vec3, turn: number) => new Float32Array([
  { kind: kinds.box, center: [0, -0.5, 0], half: [side, 0.5, side] },
  ...walls, ...columns,
  { kind: kinds.pill, center: [x, y + pill.half, z], half: [pill.radius, pill.half, pill.radius] },
  ...Array.from({ length: lampCount }, (_, i) => lamp(i, turn)),
].flatMap(({ kind, center, half }) => [...center, kind, ...half, 0]));

export interface Intent { x: number; z: number; run: boolean; jump: boolean }
export const createPlayer = () => ({ position: [0, 0, 5] as Vec3, velocity: [0, 0, 0] as Vec3 });
export type Player = ReturnType<typeof createPlayer>;

/** position is the ground point under the pill. x, z of the intent: world direction. */
export function movePlayer({ position: p, velocity: v }: Player, { x, z, run, jump }: Intent, dt: number) {
  const grounded = p[1] === 0;
  const speed = (run ? speeds.run : speeds.walk) / Math.max(1, Math.hypot(x, z));
  const grip = grounded ? 12 : 3;
  v[0] = damp(v[0], x * speed, grip, dt);
  v[2] = damp(v[2], z * speed, grip, dt);
  v[1] = grounded ? (jump ? jumpSpeed : 0) : v[1] - gravity * dt;

  const [fromX, , fromZ] = p;
  p[0] += v[0] * dt;
  p[1] = Math.max(0, p[1] + v[1] * dt);
  p[2] += v[2] * dt;
  for (const { center, half } of columns) {
    const dx = p[0] - center[0], dz = p[2] - center[2];
    const gap = Math.hypot(dx, dz) || 1e-6, reach = half[0] + pill.radius;
    if (gap < reach) { p[0] += dx * (reach / gap - 1); p[2] += dz * (reach / gap - 1); }
  }
  const limit = arena / 2 - pill.radius;
  p[0] = clamp(p[0], -limit, limit);
  p[2] = clamp(p[2], -limit, limit);
  // The fog must see the real motion, not the push against a wall.
  if (dt > 0) { v[0] = (p[0] - fromX) / dt; v[2] = (p[2] - fromZ) / dt; }
}
