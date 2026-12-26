export const STYLES = ["natural", "painted", "cel"] as const;
export type Style = (typeof STYLES)[number];
export type Show = "tour" | Style;

const HOLD = 5;
const WIPE = 1.8;

/** The style on screen, the next one, and how far the wipe between them is (0 to 1). */
export function programme(show: Show, time: number): { from: Style; to: Style; wipe: number } {
  if (show !== "tour") return { from: show, to: show, wipe: 0 };
  const beat = time / (HOLD + WIPE);
  const i = Math.floor(beat);
  const wipe = Math.max(0, (beat - i) * (HOLD + WIPE) - HOLD) / WIPE;
  return { from: STYLES[i % STYLES.length], to: STYLES[(i + 1) % STYLES.length], wipe };
}

/** The camera circles the garden, and rises and dives as it goes. */
export function flight(time: number): [number, number, number] {
  const angle = 0.35 + time * 0.13;
  const distance = 6.6 + 1.1 * Math.sin(time * 0.31);
  return [Math.sin(angle) * distance, 2.5 - 1.2 * Math.cos(time * 0.23), Math.cos(angle) * distance];
}

/** A breeze that wanders over the ground. Position and speed, both in units of the ground (0 to 1). */
export function wisp(time: number) {
  const [a, b] = [time * 0.9, time * 1.3];
  return { x: 0.5 + 0.32 * Math.sin(a), y: 0.5 + 0.32 * Math.cos(b), dx: 0.288 * Math.cos(a), dy: -0.416 * Math.sin(b) };
}
