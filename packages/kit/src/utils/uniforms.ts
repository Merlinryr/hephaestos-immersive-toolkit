export function uniformBlock(names: string[]) {
  const data = new Float32Array(Math.max(4, Math.ceil(names.length / 4) * 4));
  const offset: Record<string, number> = Object.fromEntries(names.map((n, i) => [n, i]));
  return { data, offset, set(name: string, v: number) { data[offset[name]] = v; } };
}
