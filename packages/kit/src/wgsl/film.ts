// Wyman, Sloan & Shirley, JCGT 2(2), eq. 4. Convert the 1931 observer to linear RGB.
function sensitivity(nm: number) {
  function lobe(center: number, left: number, right: number) {
    const t = (nm - center) * (nm < center ? left : right);
    return Math.exp(-0.5 * t * t);
  }
  const x = 0.362 * lobe(442, 0.0624, 0.0374) + 1.056 * lobe(599.8, 0.0264, 0.0323) - 0.065 * lobe(501.1, 0.049, 0.0382);
  const y = 0.821 * lobe(568.8, 0.0213, 0.0247) + 0.286 * lobe(530.9, 0.0613, 0.0322);
  const z = 1.217 * lobe(437, 0.0845, 0.0278) + 0.681 * lobe(459, 0.0385, 0.0725);
  return [3.2406*x - 1.5372*y - 0.4986*z, -0.9689*x + 1.8758*y + 0.0415*z, 0.0557*x - 0.204*y + 1.057*z];
}

const ratio = (a: number, b: number) => (a - b) / (a + b);
const airy = (a: number, b: number, cos: number) =>
  (a*a + b*b + 2*a*b*cos) / (1 + a*a*b*b + 2*a*b*cos);
const incoherent = (a: number, b: number) => a*a + (1 - a*a)**2 * b*b / (1 - a*a*b*b);

export interface FilmOptions {
  // refractive indices of the film and of the medium behind it, both >= 1
  film: number;
  medium: number;
  // nm at the right edge of the table
  maxThickness: number;
  width: number;
  height: number;
}

// Thin-film reflectance in air as rgba8unorm texels. x: thickness, y: cosine of the view angle.
// rgb: square root of the interference color; a: reflectance without interference. Read it with `filmLookup`.
export function filmTable({ film, medium, maxThickness, width, height }: FilmOptions) {
  const values = new Uint8ClampedArray(width * height * 4);
  const white = [0, 0, 0];
  const weights = Array.from({ length: 41 }, (_, i) => {
    const nm = 380 + i * 10, rgb = sensitivity(nm);
    for (let j = 0; j < 3; j++) white[j] += rgb[j];
    return { nm, rgb };
  });
  for (let y = 0; y < height; y++) {
    const c0 = Math.max(1e-5, y / (height - 1));
    const c1 = Math.sqrt(1 - (1 - c0*c0) / (film*film));
    const c2 = Math.sqrt(1 - (1 - c0*c0) / (medium*medium));
    const s0 = ratio(c0, film*c1), s1 = ratio(film*c1, medium*c2);
    const p0 = ratio(film*c0, c1), p1 = ratio(medium*c1, film*c2);
    const mean = 0.5 * (incoherent(s0, s1) + incoherent(p0, p1));
    for (let x = 0; x < width; x++) {
      const phase = 4 * Math.PI * film * c1 * maxThickness * x / (width - 1);
      const sum = [0, 0, 0];
      for (const { nm, rgb } of weights) {
        const cos = Math.cos(phase / nm);
        const r = 0.5 * (airy(s0, s1, cos) + airy(p0, p1, cos));
        for (let j = 0; j < 3; j++) sum[j] += rgb[j] * r;
      }
      const offset = (y * width + x) * 4;
      for (let j = 0; j < 3; j++) values[offset + j] = 255 * Math.sqrt(Math.max(0, sum[j] / white[j]));
      values[offset + 3] = 255 * mean;
    }
  }
  return values;
}

// thickness: 0..1 of maxThickness; lin: linear, clamped. Returns linear reflectance.
export const filmLookup = /* wgsl */ `
fn filmReflectance(table: texture_2d<f32>, lin: sampler, thickness: f32, cosine: f32) -> vec4f {
  let size = vec2f(textureDimensions(table));
  let r = textureSampleLevel(table, lin, (vec2f(thickness, cosine) * (size - 1.0) + 0.5) / size, 0.0);
  return vec4f(r.rgb * r.rgb, r.a);
}
`;
