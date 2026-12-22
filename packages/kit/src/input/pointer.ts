import { normalize, smoothVelocity } from "./math.ts";

export type Press = "up" | "down";

export interface PointerState {
  x: number;
  y: number;
  px: number;
  py: number;
  vx: number;
  vy: number;
  press: Press;
  pointerType: string;
  update(dt: number): void;
}

const VELOCITY_LAMBDA = 12;

export function pointer(target: HTMLElement, signal: AbortSignal): PointerState {
  let ax = 0;
  let ay = 0;
  const s: PointerState = {
    x: 0, y: 0, px: 0, py: 0, vx: 0, vy: 0, press: "up", pointerType: "mouse",
    update(dt) {
      s.vx = smoothVelocity(s.vx, ax, dt, VELOCITY_LAMBDA);
      s.vy = smoothVelocity(s.vy, ay, dt, VELOCITY_LAMBDA);
      ax = ay = 0;
    },
  };
  const reset = () => {
    s.press = "up";
    s.vx = s.vy = ax = ay = 0;
  };
  const move = (e: PointerEvent) => {
    const r = target.getBoundingClientRect();
    const px = e.clientX - r.left;
    const py = e.clientY - r.top;
    const x = normalize(px, r.width);
    const y = normalize(py, r.height);
    ax += x - s.x;
    ay += y - s.y;
    Object.assign(s, { x, y, px, py, pointerType: e.pointerType });
  };
  const on = <E extends Event>(t: EventTarget, type: string, fn: (e: E) => void) =>
    t.addEventListener(type, fn as EventListener, { signal });

  target.style.touchAction = "pan-y"; // vertical swipes still scroll the page; horizontal drags go to the scene
  // entering is a jump, not a motion
  const place = (e: PointerEvent) => {
    move(e);
    ax = ay = 0;
  };
  on<PointerEvent>(target, "pointerenter", place);
  on<PointerEvent>(target, "pointerdown", (e) => {
    place(e);
    s.press = "down";
    target.setPointerCapture(e.pointerId);
  });
  on<PointerEvent>(target, "pointermove", move);
  on<PointerEvent>(target, "pointerup", (e) => {
    move(e);
    s.press = "up";
  });
  on(target, "pointercancel", reset);
  on(target, "pointerleave", reset);
  on(window, "blur", reset);
  return s;
}

