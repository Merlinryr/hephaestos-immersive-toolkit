import { bindGroup, fullscreenPipeline, groupLayout } from "../utils/index.ts";
import { ycocg } from "../wgsl/index.ts";
import type { Pass } from "./types.ts";

const halton = (i: number, b: number) => {
  let f = 1, r = 0;
  for (; i > 0; i = Math.floor(i / b)) r += (f /= b) * (i % b);
  return r;
};
// subpixel jitter in pixels, in [-0.5, 0.5), 8-frame cycle
export const halton23 = (frame: number) => [halton((frame % 8) + 1, 2) - 0.5, halton((frame % 8) + 1, 3) - 0.5] as const;

export const taaShader = /* wgsl */ `${ycocg}
struct TaaU { feedback: f32, valid: f32, gamma: f32, _p: f32 }
@group(0) @binding(0) var cur: texture_2d<f32>;
@group(0) @binding(1) var hist: texture_2d<f32>;
@group(0) @binding(2) var vel: texture_2d<f32>;
@group(0) @binding(3) var lin: sampler;
@group(0) @binding(4) var<uniform> u: TaaU;
struct TaaOut { @location(0) history: vec4f, @location(1) color: vec4f }

// Jimenez 5-tap Catmull-Rom (corner taps dropped)
fn catmullRom(uv: vec2f) -> vec3f {
  let size = vec2f(textureDimensions(hist));
  let p = uv * size;
  let tc = floor(p - 0.5) + 0.5;
  let f = p - tc;
  let w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  let w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  let w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  let w3 = f * f * (-0.5 + 0.5 * f);
  let w12 = w1 + w2;
  let t0 = (tc - 1.0) / size;
  let t3 = (tc + 2.0) / size;
  let t12 = (tc + w2 / max(w12, vec2f(1e-5))) / size;
  var s = textureSampleLevel(hist, lin, vec2f(t12.x, t0.y), 0.0).rgb * w12.x * w0.y;
  s += textureSampleLevel(hist, lin, vec2f(t0.x, t12.y), 0.0).rgb * w0.x * w12.y;
  s += textureSampleLevel(hist, lin, t12, 0.0).rgb * w12.x * w12.y;
  s += textureSampleLevel(hist, lin, vec2f(t3.x, t12.y), 0.0).rgb * w3.x * w12.y;
  s += textureSampleLevel(hist, lin, vec2f(t12.x, t3.y), 0.0).rgb * w12.x * w3.y;
  let w = w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y;
  return max(s / max(w, 1e-5), vec3f(0.0));
}

@fragment fn fs(in: VsOut) -> TaaOut {
  let dims = vec2i(textureDimensions(cur));
  let ip = vec2i(in.pos.xy);
  var m1 = vec3f(0.0);
  var m2 = vec3f(0.0);
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let c = rgbToYcocg(textureLoad(cur, clamp(ip + vec2i(x, y), vec2i(0), dims - 1), 0).rgb);
      m1 += c;
      m2 += c * c;
    }
  }
  let current = textureLoad(cur, ip, 0).rgb;
  let mean = m1 / 9.0;
  let sigma = sqrt(max(m2 / 9.0 - mean * mean, vec3f(0.0))) * u.gamma;
  let puv = in.uv - textureSampleLevel(vel, lin, in.uv, 0.0).xy;
  let inside = all(puv >= vec2f(0.0)) && all(puv <= vec2f(1.0));
  let h = ycocgToRgb(clamp(rgbToYcocg(catmullRom(puv)), mean - sigma, mean + sigma));
  let k = select(0.0, u.feedback, inside && u.valid > 0.5);
  let out = vec4f(mix(current, h, k), 1.0);
  return TaaOut(out, out);
}`;

export interface TaaOptions { format?: GPUTextureFormat; feedback?: number; gamma?: number }
export interface TaaParams { velocity?: GPUTextureView }
export interface Taa extends Pass<GPUTextureView, GPUTextureView, TaaParams> {
  reset(): void;
  readonly history: GPUTextureView | undefined;
}

// velocity: rg = uv(current) - uv(previous); jitter the projection with halton23 yourself
export function createTaa(device: GPUDevice, { format = "rgba16float", feedback = 0.9, gamma = 1 }: TaaOptions = {}): Taa {
  const layout = groupLayout(device, ["tex", "tex", "tex", "sampler", "uniform"]);
  const pipeline = fullscreenPipeline(device, layout, taaShader, [{ format: "rgba16float" }, { format }]);
  const lin = device.createSampler({ magFilter: "linear", minFilter: "linear" });
  const buffer = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const still = device.createTexture({ size: [1, 1], format: "rg16float", usage: GPUTextureUsage.TEXTURE_BINDING });
  const stillView = still.createView();
  let textures: GPUTexture[] = [];
  let views: GPUTextureView[] = [];
  let frame = 0;
  return {
    get history() { return views[frame % 2]; },
    reset() { frame = 0; },
    resize(w, h) {
      for (const t of textures) t.destroy();
      textures = [0, 1].map(() => device.createTexture({ size: [w, h], format: "rgba16float", usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING }));
      views = textures.map((t) => t.createView());
      frame = 0;
    },
    encode(encoder, src, dst, { velocity = stillView } = {}) {
      device.queue.writeBuffer(buffer, 0, new Float32Array([feedback, frame > 0 ? 1 : 0, gamma, 0]));
      const [prev, next] = [views[frame % 2], views[(frame + 1) % 2]];
      // shortcut: bind group per frame since src/velocity may change; cache if it shows in profiles
      const group = bindGroup(device, layout, [src, prev, velocity, lin, buffer]);
      const pass = encoder.beginRenderPass({
        colorAttachments: [next, dst].map((view) => ({ view, loadOp: "clear" as const, storeOp: "store" as const })),
      });
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, group);
      pass.draw(3);
      pass.end();
      frame++;
    },
    destroy() { for (const t of textures) t.destroy(); still.destroy(); buffer.destroy(); textures = []; },
  };
}
