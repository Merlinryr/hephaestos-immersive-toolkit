export function uniformBlock(names: string[]) {
  const data = new Float32Array(Math.max(4, Math.ceil(names.length / 4) * 4));
  const offset: Record<string, number> = Object.fromEntries(names.map((n, i) => [n, i]));
  return { data, offset, set(name: string, v: number) { data[offset[name]] = v; } };
}

// No vec3: its 16-byte alignment would need padding. Use a vec4.
export type Uniform = number | [number, number] | [number, number, number, number];
export type Uniforms = Record<string, Uniform>;

const size = (value: Uniform) => typeof value === "number" ? 1 : value.length;
// Widest first, so WGSL offsets stay tight without padding.
const sorted = (values: Uniforms) => Object.entries(values).sort(([, a], [, b]) => size(b) - size(a));

// uniformStruct and packUniforms must get the same keys in the same order
export function uniformStruct(name: string, values: Uniforms) {
  return `struct ${name} {\n${sorted(values).map(([key, value]) => `  ${key}: ${size(value) === 1 ? "f32" : `vec${size(value)}f`},`).join("\n")}\n}\n`;
}

export function packUniforms(values: Uniforms) {
  const flat = sorted(values).flatMap(([, value]) => value);
  const data = new Float32Array(Math.ceil(flat.length / 4) * 4);
  data.set(flat);
  return data;
}
