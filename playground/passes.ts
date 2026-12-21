// ?pass=mipchain|bloom|grade|taa|shadow|fog|fog-volumetric|fluid|particles|light-chain (default light-chain), ?capture, ?debug
import { mount } from "@hephaestos/kit/shell";
import { groupLayout, bindGroup, fullscreenUvVS } from "@hephaestos/kit/utils";
import { hash } from "@hephaestos/kit/wgsl";
import { createMipChain, createBloom, createGrade, createGpuTimer } from "@hephaestos/kit/passes";
import { createTaa, halton23 } from "@hephaestos/kit/passes/taa";
import { createShadowMap, shadowPcf, shadowPcss, snapOrthoLightMatrix } from "@hephaestos/kit/passes/shadow";
import { createFog } from "@hephaestos/kit/passes/fog";
import { createFluid, type Splat } from "@hephaestos/kit/sim/fluid";
import { createParticles } from "@hephaestos/kit/sim/particles";

type V3 = [number, number, number];
const mode = new URLSearchParams(location.search).get("pass") ?? "light-chain";

const mul = (a: Float32Array, b: Float32Array) => {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
};
const invert = (m: Float32Array) => {
  const a = Array.from({ length: 4 }, (_, r) => [...Array.from({ length: 4 }, (_, c) => m[c * 4 + r]), ...[0, 1, 2, 3].map((i) => +(i === r))]);
  for (let c = 0; c < 4; c++) {
    const p = a.slice(c).reduce((best, row, i) => (Math.abs(row[c]) > Math.abs(a[best][c]) ? i + c : best), c);
    [a[c], a[p]] = [a[p], a[c]];
    const d = a[c][c];
    a[c] = a[c].map((v) => v / d);
    for (let r = 0; r < 4; r++) if (r !== c) { const f = a[r][c]; a[r] = a[r].map((v, i) => v - f * a[c][i]); }
  }
  return new Float32Array(16).map((_, i) => a[i % 4][4 + Math.floor(i / 4)]);
};
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const norm = (a: V3): V3 => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const lookAt = (eye: V3, at: V3) => {
  const z = norm(sub(eye, at)), x = norm(cross([0, 1, 0], z)), y = cross(z, x);
  return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]);
};
const perspective = (fovy: number, aspect: number, near: number, far: number, jx = 0, jy = 0) => {
  const f = 1 / Math.tan(fovy / 2);
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, jx, jy, far / (near - far), -1, 0, 0, (near * far) / (near - far), 0]);
};

const SCENE = /* wgsl */ `${fullscreenUvVS}${hash}${shadowPcf}${shadowPcss}
override PCSS: bool = false;
struct U { viewProj: mat4x4f, invViewProj: mat4x4f, lightVP: mat4x4f, invLightVP: mat4x4f, eye: vec3f, time: f32, sun: vec3f, texelWorld: f32 }
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var shadowMap: texture_depth_2d;
@group(0) @binding(2) var cmp: sampler_comparison;
@group(0) @binding(3) var pt: sampler;
struct Hit { t: f32, n: vec3f, id: i32 }
fn sphere(ro: vec3f, rd: vec3f, c: vec3f, r: f32, id: i32, h: ptr<function, Hit>) {
  let oc = ro - c;
  let b = dot(oc, rd);
  let d = b * b - dot(oc, oc) + r * r;
  if (d < 0.0) { return; }
  let t = -b - sqrt(d);
  if (t > 1e-3 && t < (*h).t) { *h = Hit(t, normalize(oc + rd * t), id); }
}
fn trace(ro: vec3f, rd: vec3f, ground: bool) -> Hit {
  var h = Hit(1e9, vec3f(0.0), -1);
  if (ground && rd.y < -1e-4) { let t = -ro.y / rd.y; if (t < 60.0) { h = Hit(t, vec3f(0.0, 1.0, 0.0), 0); } }
  let s = u.time;
  sphere(ro, rd, vec3f(-1.4, 0.8 + 0.15 * sin(s), 0.0), 0.8, 1, &h);
  sphere(ro, rd, vec3f(1.3, 0.6, 0.4), 0.6, 2, &h);
  sphere(ro, rd, vec3f(1.6 * cos(s * 0.7), 0.35, 1.4 + 0.6 * sin(s * 0.7)), 0.3, 3, &h);
  return h;
}
fn ray(m: mat4x4f, uv: vec2f) -> array<vec3f, 2> {
  let ndc = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
  let a = m * vec4f(ndc, 0.0, 1.0);
  let b = m * vec4f(ndc, 1.0, 1.0);
  return array<vec3f, 2>(a.xyz / a.w, normalize(b.xyz / b.w - a.xyz / a.w));
}
struct Out { @location(0) color: vec4f, @builtin(frag_depth) depth: f32 }
@fragment fn shade(in: VsOut) -> Out {
  let r = ray(u.invViewProj, in.uv);
  let h = trace(r[0], r[1], true);
  if (h.id < 0) {
    let sky = mix(vec3f(0.5, 0.55, 0.6), vec3f(0.12, 0.2, 0.4), clamp(r[1].y * 2.0, 0.0, 1.0));
    return Out(vec4f(sky + vec3f(40.0, 30.0, 20.0) * pow(max(dot(r[1], u.sun), 0.0), 800.0), 1.0), 1.0);
  }
  let p = r[0] + r[1] * h.t;
  var vis = 1.0;
  if (PCSS) { vis = shadowPcss(shadowMap, cmp, pt, u.lightVP, p, h.n, u.sun, u.texelWorld, 600.0, in.pos.xy); }
  else { vis = shadowPcf(shadowMap, cmp, u.lightVP, p, h.n, u.sun, u.texelWorld, 1.5, in.pos.xy); }
  let checker = select(0.55, 0.45, (i32(floor(p.x)) + i32(floor(p.z))) % 2 == 0);
  let albedo = array<vec3f, 4>(vec3f(checker), vec3f(0.8, 0.25, 0.2), vec3f(0.2, 0.5, 0.8), vec3f(1.0))[h.id];
  var c = albedo * (vec3f(3.0, 2.7, 2.3) * max(dot(h.n, u.sun), 0.0) * vis + vec3f(0.15, 0.18, 0.25) * (0.5 + 0.5 * h.n.y));
  if (h.id == 3) { c = vec3f(12.0, 6.0, 2.0); }
  let clip = u.viewProj * vec4f(p, 1.0);
  return Out(vec4f(c, 1.0), clamp(clip.z / clip.w, 0.0, 1.0));
}
@fragment fn caster(in: VsOut) -> @builtin(frag_depth) f32 {
  let r = ray(u.invLightVP, in.uv);
  let h = trace(r[0], r[1], false);
  if (h.id < 0) { discard; }
  return (u.lightVP * vec4f(r[0] + r[1] * h.t, 1.0)).z;
}`;

const app = document.getElementById("app")!;
const hud = document.getElementById("hud")!;
if (location.search.includes("capture")) hud.remove();

mount(app, ({ device, context, format, shader, setPassTimings, own }) => {
  const timer = createGpuTimer(device);
  setPassTimings(timer.timings);
  const hdr = "rgba16float";
  const grade = createGrade(device, { format, tonemap: mode === "grade" ? "neutral" : "agx", ...(mode === "grade" && { saturation: 1.2, contrast: 1.1, vignette: 0.6 }) });
  const mip = mode === "mipchain" ? createMipChain(device) : undefined;
  const bloom = mode === "bloom" || mode === "light-chain" ? createBloom(device, { intensity: 0.2 }) : undefined;
  const taa = mode === "taa" ? createTaa(device) : undefined;
  const shadow = createShadowMap(device, { size: 1024 });
  const fog = mode === "fog" ? createFog(device, { density: 0.08, falloff: 0.5 })
    : mode === "fog-volumetric" ? createFog(device, { mode: "volumetric", shadow, halfRes: true, density: 0.12, falloff: 0.4 }) : undefined;
  const fluid = mode === "fluid" || mode === "particles" ? createFluid(device) : undefined;
  const particles = mode === "particles" ? createParticles(device, { capacity: 32768, fluid }) : undefined;
  const passes = [grade, mip, bloom, taa, fog, fluid, particles].filter((p) => !!p);
  const scene = !fluid;

  const layout = groupLayout(device, ["uniform", "depth", "compare", "nearest"], 2);
  const module = shader(SCENE, "passes-scene");
  const pl = device.createPipelineLayout({ bindGroupLayouts: [layout] });
  const depthStencil: GPUDepthStencilState = { format: "depth32float", depthWriteEnabled: true, depthCompare: "always" };
  const shade = device.createRenderPipeline({ layout: pl, vertex: { module }, fragment: { module, entryPoint: "shade", targets: [{ format: hdr }], constants: { PCSS: +(mode === "shadow") } }, depthStencil });
  const caster = device.createRenderPipeline({ layout: pl, vertex: { module }, fragment: { module, entryPoint: "caster", targets: [] }, depthStencil });
  const data = new Float32Array(72);
  const ubo = device.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  // the caster pass writes the shadow map, so it gets a group without it
  const blank = device.createTexture({ size: [1, 1], format: "depth32float", usage: GPUTextureUsage.TEXTURE_BINDING });
  const groups = [shadow.view, blank.createView()].map((v) => bindGroup(device, layout, [ubo, v, shadow.compareSampler, shadow.depthSampler]));

  let w = 1, h = 1, frame = 0;
  let textures: GPUTexture[] = [];
  own(() => {
    for (const p of passes) p.destroy();
    shadow.destroy();
    timer.destroy();
    ubo.destroy();
    blank.destroy();
    for (const t of textures) t.destroy();
  });
  let a!: GPUTextureView, b!: GPUTextureView, depth!: GPUTextureView;
  const eye: V3 = [0, 2.6, 7], sun = norm([0.5, 0.8, 0.3]);
  const info = { mode, supported: timer.supported, timings: timer.timings, width: 0, height: 0 };
  (globalThis as any).passInfo = info;

  return {
    resize(width, height) {
      [w, h] = [width, height];
      Object.assign(info, { width, height });
      for (const t of textures) t.destroy();
      const make = (f: GPUTextureFormat) => device.createTexture({ size: [w, h], format: f, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
      textures = [make(hdr), make(hdr), make("depth32float")];
      [a, b, depth] = textures.map((t) => t.createView());
      for (const p of passes) p.resize(w, h);
    },
    draw(dt, time) {
      const [jx, jy] = taa ? halton23(frame).map((j, i) => (2 * j) / (i ? h : w)) : [0, 0];
      frame++;
      const viewProj = mul(perspective(0.9, w / h, 0.1, 100, jx, jy), lookAt(eye, [0, 0.7, 0]));
      const lightVP = snapOrthoLightMatrix([-sun[0], -sun[1], -sun[2]], [0, 0.5, 0.5], 4, shadow.size);
      const invViewProj = invert(viewProj);
      data.set(viewProj, 0); data.set(invViewProj, 16); data.set(lightVP, 32); data.set(invert(lightVP), 48);
      data.set([...eye, time % 1000, ...sun, 8 / shadow.size], 64);
      device.queue.writeBuffer(ubo, 0, data);
      const out = context.getCurrentTexture().createView();
      const enc = device.createCommandEncoder();
      const run = (name: string, fn: () => void) => timer.measure(enc, name, fn);
      if (scene) {
        run("shadow", () => shadow.encode(enc, (pass) => { pass.setPipeline(caster); pass.setBindGroup(0, groups[1]); pass.draw(3); }, undefined));
        run("scene", () => {
          const pass = enc.beginRenderPass({
            colorAttachments: [{ view: a, loadOp: "clear", storeOp: "store", clearValue: [0, 0, 0, 1] }],
            depthStencilAttachment: { view: depth, depthClearValue: 1, depthLoadOp: "clear", depthStoreOp: "store" },
          });
          pass.setPipeline(shade); pass.setBindGroup(0, groups[0]); pass.draw(3); pass.end();
        });
      }
      let src = a;
      const t = time;
      const splats: Splat[] = [0, Math.PI].map((o) => ({
        x: 0.5 + 0.22 * Math.cos(t * 1.3 + o), y: 0.5 + 0.22 * Math.sin(t * 1.3 + o),
        dx: -0.6 * Math.sin(t * 1.3 + o), dy: 0.6 * Math.cos(t * 1.3 + o),
        color: [0.5 + 0.5 * Math.cos(t + o), 0.5 + 0.5 * Math.cos(t + o + 2.1), 0.5 + 0.5 * Math.cos(t + o + 4.2)].map((c) => c * 0.6) as V3,
      }));
      if (mip) run("mipchain", () => mip.encode(enc, a, b, 3)), (src = b);
      if (bloom) run("bloom", () => bloom.encode(enc, a, b)), (src = b);
      if (taa) run("taa", () => taa.encode(enc, a, b)), (src = b);
      if (fog) run(mode, () => fog.encode(enc, a, b, { depth, invViewProj, camera: eye, sunDir: sun, lightViewProj: lightVP, time })), (src = b);
      if (fluid) run("fluid", () => fluid.encode(enc, a, particles ? undefined : b, { dt, splats })), (src = b);
      if (particles) run("particles", () => particles.encode(enc, a, b, { dt, time })), (src = b);
      run("grade", () => grade.encode(enc, src, out, time));
      timer.resolve(enc);
      device.queue.submit([enc.finish()]);
      timer.read();
    },
  };
}, {
  onError: (e) => console.error(`${e.kind}: ${e.message}`),
  onStatus: (s) => void (hud.textContent = `${mode} ${s}`),
  debug: () => import("@hephaestos/kit/debug"),
});
