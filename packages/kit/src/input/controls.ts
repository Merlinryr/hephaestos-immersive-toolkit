import { damp, orbitAngles, orbitEye, parallaxEye, type Vec3 } from "./math.ts";
import type { PointerState } from "./pointer.ts";

export interface Camera {
  eye: Vec3;
  target: Vec3;
}

export interface Control {
  camera: Camera;
  update(dt: number): void;
}

const LAMBDA = 8;
const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export function orbit(p: PointerState, o: { target?: Vec3; distance?: number; sensitivity?: number } = {}): Control {
  const target = o.target ?? [0, 0, 0];
  const distance = o.distance ?? 3;
  const sens = o.sensitivity ?? 0.005;
  let goal = { yaw: 0, pitch: 0 };
  let yaw = 0;
  let pitch = 0;
  let last: [number, number] | null = null;
  const camera: Camera = { eye: orbitEye(target, 0, 0, distance), target };
  return {
    camera,
    update(dt) {
      if (p.press === "down") {
        if (last) goal = orbitAngles(goal.yaw, goal.pitch, p.px - last[0], p.py - last[1], sens);
        last = [p.px, p.py];
      } else last = null;
      yaw = damp(yaw, goal.yaw, LAMBDA, dt);
      pitch = damp(pitch, goal.pitch, LAMBDA, dt);
      camera.eye = orbitEye(target, yaw, pitch, distance);
    },
  };
}

export function parallax(p: PointerState, o: { base?: Vec3; target?: Vec3; amount?: number } = {}): Control {
  const base = o.base ?? [0, 0, 3];
  const amount = (o.amount ?? 0.3) * (reducedMotion() ? 0.25 : 1);
  let x = 0;
  let y = 0;
  const camera: Camera = { eye: [...base], target: o.target ?? [0, 0, 0] };
  return {
    camera,
    update(dt) {
      x = damp(x, p.x, LAMBDA, dt);
      y = damp(y, p.y, LAMBDA, dt);
      camera.eye = parallaxEye(base, x, y, amount);
    },
  };
}

export function drift(o: { target?: Vec3; distance?: number; speed?: number } = {}): Control {
  const target = o.target ?? [0, 0, 0];
  const distance = o.distance ?? 3;
  const speed = reducedMotion() ? 0 : (o.speed ?? 0.1);
  let t = 0;
  const camera: Camera = { eye: orbitEye(target, 0, 0, distance), target };
  return {
    camera,
    update(dt) {
      t += dt * speed;
      camera.eye = orbitEye(target, t, Math.sin(t * 0.7) * 0.2, distance);
    },
  };
}
