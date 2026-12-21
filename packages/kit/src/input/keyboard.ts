export interface KeyboardState {
  keys: Set<string>;
  has(code: string): boolean;
}

export function keyboard(canvas: HTMLElement, signal: AbortSignal): KeyboardState {
  const keys = new Set<string>();
  if (!canvas.hasAttribute("tabindex")) canvas.tabIndex = 0;
  const on = (type: string, fn: (e: KeyboardEvent) => void) =>
    canvas.addEventListener(type, fn as EventListener, { signal });
  on("keydown", (e) => keys.add(e.code));
  on("keyup", (e) => keys.delete(e.code));
  canvas.addEventListener("blur", () => keys.clear(), { signal });
  return { keys, has: (code) => keys.has(code) };
}
