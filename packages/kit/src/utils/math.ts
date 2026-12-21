export const pixelRatio = (cssW: number, cssH: number, dpr: number, budget: number) =>
  Math.min(2, dpr, Math.sqrt(budget / Math.max(1, cssW * cssH)));

export const clampDelta = (dt: number, max: number) => Math.min(Math.max(dt, 0), max);

export const snapRate = (rate: number, loopSeconds: number) => {
  const w = (2 * Math.PI) / loopSeconds;
  return Math.round(rate / w) * w;
};
