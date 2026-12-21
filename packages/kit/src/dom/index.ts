export type Rect = { left: number; top: number; width: number; height: number };
export type View = { cx: number; cy: number; w: number; h: number; left: number; right: number; top: number; bottom: number };
export type Tracked = { view: View; progress: number; visible: boolean };
export type Viewport = { width: number; height: number; dpr: number };

export const rectToView = (r: Rect, c: Rect): View => {
  const left = ((r.left - c.left) / c.width) * 2 - 1;
  const right = ((r.left + r.width - c.left) / c.width) * 2 - 1;
  const top = 1 - ((r.top - c.top) / c.height) * 2;
  const bottom = 1 - ((r.top + r.height - c.top) / c.height) * 2;
  return { cx: (left + right) / 2, cy: (top + bottom) / 2, w: right - left, h: top - bottom, left, right, top, bottom };
};

export const viewVisible = (v: View) => v.right > -1 && v.left < 1 && v.top > -1 && v.bottom < 1;

// 0 when the element's top meets the viewport bottom, 1 when its bottom meets the viewport top
export const scrollProgress = (r: Rect, viewportHeight: number) =>
  Math.min(1, Math.max(0, (viewportHeight - r.top) / (viewportHeight + r.height)));

export const track = (elements: Element[], canvas: HTMLCanvasElement, signal: AbortSignal) => ({
  update: (): Tracked[] => {
    if (signal.aborted) return [];
    const c = canvas.getBoundingClientRect();
    return elements.map((el) => {
      const r = el.getBoundingClientRect();
      const view = rectToView(r, c);
      return { view, progress: scrollProgress(r, innerHeight), visible: viewVisible(view) };
    });
  },
});

export const viewport = (signal: AbortSignal, onChange: (v: Viewport) => void) => {
  const emit = () => onChange({ width: innerWidth, height: innerHeight, dpr: devicePixelRatio });
  let dprAbort: AbortController;
  const armDpr = () => {
    dprAbort?.abort();
    dprAbort = new AbortController();
    matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener(
      "change",
      () => (armDpr(), emit()),
      { once: true, signal: AbortSignal.any([signal, dprAbort.signal]) },
    );
  };
  addEventListener("resize", emit, { signal });
  armDpr();
};
