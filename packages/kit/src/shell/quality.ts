export interface QualityOptions {
  scales?: number[];
  degrade?: string[];
  high?: number;
  low?: number;
  downAfter?: number;
  upAfter?: number;
}

export interface QualityState {
  level: number;
  scale: number;
  disabledSteps: string[];
  degraded: boolean;
}

// D8: resolution first, then graph steps; hysteresis via separate high/low thresholds and hold times (ms)
export function createQuality({
  scales = [1, 0.85, 0.7, 0.55],
  degrade = [],
  high = 22,
  low = 18,
  downAfter = 1000,
  upAfter = 3000,
}: QualityOptions = {}) {
  const max = scales.length - 1 + degrade.length;
  let level = 0;
  let avg = 0;
  let over = 0;
  let under = 0;
  const state = (): QualityState => ({
    level,
    scale: scales[Math.min(level, scales.length - 1)],
    disabledSteps: degrade.slice(0, Math.max(0, level - scales.length + 1)),
    degraded: level > 0,
  });
  return {
    get state() { return state(); },
    // returns the new state when the level changes
    sample(ms: number): QualityState | undefined {
      avg = avg ? avg + (ms - avg) * 0.1 : ms;
      over = avg > high ? over + ms : 0;
      under = avg < low ? under + ms : 0;
      const next = over >= downAfter ? Math.min(max, level + 1) : under >= upAfter ? Math.max(0, level - 1) : level;
      if (over >= downAfter || under >= upAfter) over = under = 0;
      if (next === level) return;
      level = next;
      avg = 0;
      return state();
    },
  };
}
