import { additive, bindGroup, fullscreenUvVS, groupLayout, workgroups } from "../utils/index.ts";
import { hash, noise } from "../wgsl/index.ts";
import type { Pass } from "../passes/types.ts";

const COMMON = /* wgsl */ `
struct Particle { pos: vec2f, vel: vec2f, life: f32, maxLife: f32, _p0: f32, _p1: f32 }
struct PU { dt: f32, time: f32, gravity: vec2f, emitter: vec2f, spread: f32, curl: f32, drag: f32, fluid: f32, size: f32, aspect: f32, count: u32, frame: u32, intensity: f32, _p: f32 }
`;

export const particlesUpdateShader = /* wgsl */ `${hash}${noise}${COMMON}
@group(0) @binding(0) var<storage, read_write> ps: array<Particle>;
@group(0) @binding(1) var fluidVel: texture_2d<f32>;
@group(0) @binding(2) var lin: sampler;
@group(0) @binding(3) var<uniform> u: PU;

fn rand(s: ptr<function, u32>) -> f32 { *s = hashPcg(*s); return f32(*s) * (1.0 / 4294967295.0); }
fn curlNoise(p: vec2f) -> vec2f {
  let e = 0.01;
  let q = p * 4.0 + vec2f(0.0, u.time * 0.1);
  let dx = noise2(q + vec2f(e, 0.0)) - noise2(q - vec2f(e, 0.0));
  let dy = noise2(q + vec2f(0.0, e)) - noise2(q - vec2f(0.0, e));
  return vec2f(dy, -dx) / (2.0 * e);
}
@compute @workgroup_size(64) fn update(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= u.count) { return; }
  var p = ps[i];
  p.life -= u.dt;
  if (p.life <= 0.0) {
    var s = hashPcg(i ^ hashPcg(u.frame));
    let a = rand(&s) * 6.2831853;
    let r = sqrt(rand(&s)) * u.spread;
    p.pos = u.emitter + vec2f(cos(a) / max(u.aspect, 1e-3), sin(a)) * r;
    p.vel = vec2f(cos(a), sin(a)) * rand(&s) * 0.05;
    p.maxLife = 1.0 + rand(&s) * 3.0;
    p.life = p.maxLife;
  }
  let fv = textureSampleLevel(fluidVel, lin, p.pos, 0.0).xy / vec2f(textureDimensions(fluidVel));
  let acc = u.gravity + curlNoise(p.pos) * u.curl + (fv - p.vel) * u.fluid - p.vel * u.drag;
  p.vel += acc * u.dt;
  p.pos += p.vel * u.dt;
  ps[i] = p;
}`;

export const particlesRenderShader = /* wgsl */ `${fullscreenUvVS}${COMMON}
@group(0) @binding(0) var<storage, read> ps: array<Particle>;
@group(0) @binding(1) var<uniform> u: PU;
@group(0) @binding(2) var src: texture_2d<f32>;
@group(0) @binding(3) var lin: sampler;
struct POut { @builtin(position) pos: vec4f, @location(0) q: vec2f, @location(1) color: vec3f }
@vertex fn quad(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> POut {
  let p = ps[i];
  let corner = vec2f(f32(v & 1u), f32((v >> 1u) & 1u)) * 2.0 - 1.0;
  let k = clamp(p.life / max(p.maxLife, 1e-3), 0.0, 1.0);
  let alive = select(0.0, 1.0, p.life > 0.0);
  let ndc = (p.pos * 2.0 - 1.0) * vec2f(1.0, -1.0) + corner * u.size * alive * vec2f(1.0 / max(u.aspect, 1e-3), 1.0);
  let speed = min(length(p.vel) * 4.0, 1.0);
  let c = mix(vec3f(1.0, 0.45, 0.15), vec3f(0.3, 0.6, 1.0), speed) * k * sin(k * 3.14159) * u.intensity;
  return POut(vec4f(ndc, 0.0, 1.0), corner, c);
}
@fragment fn spot(in: POut) -> @location(0) vec4f {
  let r = 1.0 - dot(in.q, in.q);
  if (r <= 0.0) { discard; }
  return vec4f(in.color * r * r, 0.0);
}
@fragment fn blit(in: VsOut) -> @location(0) vec4f { return vec4f(textureSampleLevel(src, lin, in.uv, 0.0).rgb, 1.0); }`;

type Vec2 = readonly [number, number];
export interface ParticleSettings { gravity: Vec2; emitter: Vec2; spread: number; curl: number; drag: number; fluid: number; size: number; intensity: number }
export interface ParticlesOptions { capacity?: number; format?: GPUTextureFormat; fluid?: { readonly velocityView: GPUTextureView }; settings?: Partial<ParticleSettings> }
export interface ParticlesParams { dt: number; time?: number; timeScale?: number }
export interface Particles extends Pass<GPUTextureView | undefined, GPUTextureView, ParticlesParams> {
  readonly settings: ParticleSettings;
  readonly buffer: GPUBuffer;
  readonly capacity: number;
}

export const PARTICLE_BYTES = 32;
export const particleDispatch = (capacity: number) => workgroups(capacity, 64);

// 2D particles in uv space; renders 6-vertex instanced quads from the storage buffer, no vertex buffers
export function createParticles(device: GPUDevice, { capacity = 65536, format = "rgba16float", fluid, settings: init }: ParticlesOptions = {}): Particles {
  const settings: ParticleSettings = { gravity: [0, 0.05], emitter: [0.5, 0.5], spread: 0.15, curl: 0.02, drag: 0.5, fluid: 4, size: 0.006, intensity: 1, ...init };
  const buffer = device.createBuffer({ size: capacity * PARTICLE_BYTES, usage: GPUBufferUsage.STORAGE });
  const uniforms = device.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const data = new ArrayBuffer(64);
  const f32 = new Float32Array(data);
  const u32 = new Uint32Array(data);
  const lin = device.createSampler({ magFilter: "linear", minFilter: "linear" });
  const still = device.createTexture({ size: [1, 1], format: "rgba16float", usage: GPUTextureUsage.TEXTURE_BINDING });
  const stillView = still.createView();
  const cLayout = groupLayout(device, ["storage", "tex", "sampler", "uniform"], 4);
  const rLayout = groupLayout(device, ["read", "uniform", "tex", "sampler"], 3);
  const update = device.createComputePipeline({
    layout: device.createPipelineLayout({ bindGroupLayouts: [cLayout] }),
    compute: { module: device.createShaderModule({ code: particlesUpdateShader }), entryPoint: "update" },
  });
  const rModule = device.createShaderModule({ code: particlesRenderShader });
  const rPipeLayout = device.createPipelineLayout({ bindGroupLayouts: [rLayout] });
  const draw = device.createRenderPipeline({
    layout: rPipeLayout,
    vertex: { module: rModule, entryPoint: "quad" },
    fragment: { module: rModule, entryPoint: "spot", targets: [{ format, blend: additive }] },
    primitive: { topology: "triangle-strip" },
  });
  const blit = device.createRenderPipeline({ layout: rPipeLayout, vertex: { module: rModule, entryPoint: "vs" }, fragment: { module: rModule, entryPoint: "blit", targets: [{ format }] } });
  let aspect = 1;
  let frame = 0;
  let time = 0;
  let cGroup: [GPUTextureView, GPUBindGroup] | undefined;
  let rGroup: [GPUTextureView, GPUBindGroup] | undefined;
  return {
    settings, buffer, capacity,
    resize(w, h) { aspect = w / h; },
    encode(encoder, src, dst, params) {
      const dt = Math.min(params?.dt ?? 1 / 60, 1 / 30) * (params?.timeScale ?? 1);
      time = params?.time ?? time + dt;
      const s = settings;
      f32.set([dt, time % 1000, ...s.gravity, ...s.emitter, s.spread, s.curl, s.drag, fluid ? s.fluid : 0, s.size, aspect]);
      u32[12] = capacity;
      u32[13] = frame++ % 0x7fffffff;
      f32[14] = s.intensity;
      device.queue.writeBuffer(uniforms, 0, data);
      const vel = fluid?.velocityView ?? stillView;
      if (cGroup?.[0] !== vel) cGroup = [vel, bindGroup(device, cLayout, [buffer, vel, lin, uniforms])];
      const cp = encoder.beginComputePass();
      cp.setPipeline(update);
      cp.setBindGroup(0, cGroup[1]);
      cp.dispatchWorkgroups(particleDispatch(capacity));
      cp.end();
      const from = src ?? stillView;
      if (rGroup?.[0] !== from) rGroup = [from, bindGroup(device, rLayout, [buffer, uniforms, from, lin])];
      const rp = encoder.beginRenderPass({ colorAttachments: [{ view: dst, clearValue: [0, 0, 0, 1], loadOp: "clear", storeOp: "store" }] });
      rp.setBindGroup(0, rGroup[1]);
      if (src) { rp.setPipeline(blit); rp.draw(3); }
      rp.setPipeline(draw);
      rp.draw(4, capacity);
      rp.end();
    },
    destroy() { buffer.destroy(); uniforms.destroy(); still.destroy(); },
  };
}
