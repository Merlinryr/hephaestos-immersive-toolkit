const runFrom = 0.9;

/** Thumb stick and jump button. x is right, y is ahead, both from -1 to 1. A stick pushed to its edge runs. */
export function touchControls(stick: HTMLElement, button: HTMLElement, signal: AbortSignal) {
  const state = { x: 0, y: 0, run: false, jump: false };
  const on = (target: HTMLElement, types: string[], fn: (e: PointerEvent) => void) => {
    for (const type of types) target.addEventListener(type, fn as EventListener, { signal });
  };
  const tilt = (x: number, y: number) => {
    const length = Math.hypot(x, y), scale = 1 / Math.max(1, length);
    Object.assign(state, { x: x * scale, y: y * scale, run: length > runFrom });
    stick.style.setProperty("--x", String(state.x));
    stick.style.setProperty("--y", String(-state.y));
  };
  let finger: number | undefined;
  on(stick, ["pointerdown"], (e) => {
    if (finger !== undefined) return;
    finger = e.pointerId;
    stick.setPointerCapture(finger);
  });
  on(stick, ["pointerdown", "pointermove"], (e) => {
    if (e.pointerId !== finger) return;
    const { left, top, width } = stick.getBoundingClientRect(), radius = width / 2;
    tilt((e.clientX - left) / radius - 1, 1 - (e.clientY - top) / radius);
  });
  on(stick, ["lostpointercapture"], (e) => {
    if (e.pointerId !== finger) return;
    finger = undefined;
    tilt(0, 0);
  });
  on(button, ["pointerdown"], (e) => { button.setPointerCapture(e.pointerId); state.jump = true; });
  on(button, ["lostpointercapture"], () => { state.jump = false; });
  signal.addEventListener("abort", () => tilt(0, 0));
  return state;
}
