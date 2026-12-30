import { mount } from "hephaestos-core/shell";
import { clamp, damp, keyboard, orbitAngles, orbitEye, pointer, type Vec3 } from "hephaestos-core/input";
import { createGrade } from "hephaestos-core/passes/grade";
import { createShadowMap, shadowPcf, snapOrthoLightMatrix } from "hephaestos-core/passes/shadow";
import { createGpuTimer } from "hephaestos-core/passes/timing";
import { bindGroup, groupLayout, packUniforms, uniformStruct, type Uniforms } from "hephaestos-core/utils";
import { hash } from "hephaestos-core/wgsl";
import { view } from "../styles/view";
import { createFluid } from "./fluid";
import { look } from "./settings";
import { touchControls } from "./touch";
import { arena, createPlayer, firstBlocker, kinds, lampCount, movePlayer, packBodies, pill } from "./world";
import shared from "./common.wgsl?raw";
import fogCode from "./fog.wgsl?raw";
import lampCode from "./lamps.wgsl?raw";
import sceneCode from "./scene.wgsl?raw";

const hdr = "rgba16float", depthFormat = "depth32float";
const samples = 4;
const segments = 48, quads = 256;
const shadowSize = 2048, shadowRadius = arena * 0.75;
const uniforms = {
  ...look,
  player: [0, 0, 0, 0], motion: [0, 0, 0, 0], sun: [0, 0, 0, 0], eye: [0, 0, 0, 0],
  dt: 0, time: 0,
} satisfies Uniforms;
const common = `${uniformStruct("Scene", uniforms)}
const arena = ${arena}.0; const segments = ${segments}u; const quads = ${quads}u;
const boxKind = ${kinds.box}.0; const columnKind = ${kinds.column}.0; const pillKind = ${kinds.pill}.0; const lampKind = ${kinds.lamp}.0;
const lampCount = ${lampCount}u; const firstBlocker = ${firstBlocker}u;
const shadowTexel = ${2 * shadowRadius / shadowSize};
${shared}`;

const stage = document.getElementById("stage")!;
const status = document.getElementById("status")!;

const handle = mount(stage, (ctx) => {
  const { device, context, canvas, format, own, shader, signal } = ctx;
  const buffer = (size: number, usage: GPUBufferUsageFlags) => {
    const b = device.createBuffer({ size, usage: usage | GPUBufferUsage.COPY_DST });
    own(() => b.destroy());
    return b;
  };
  const player = createPlayer();
  let lampTurn = 0;
  const bodies = packBodies(player.position, lampTurn);
  const cameraBuffer = buffer(192, GPUBufferUsage.UNIFORM);
  const uniformBuffer = buffer(packUniforms(uniforms).byteLength, GPUBufferUsage.UNIFORM);
  const bodyBuffer = buffer(bodies.byteLength, GPUBufferUsage.STORAGE);
  const linear = device.createSampler({ minFilter: "linear", magFilter: "linear" });
  const fluid = createFluid(ctx, common, uniformBuffer, bodyBuffer, linear);
  const shadow = createShadowMap(device, { size: shadowSize });
  const grade = createGrade(device, { format, vignette: 0.35, grain: 0, saturation: 1.1 });
  const timer = location.search.includes("debug") ? createGpuTimer(device) : undefined;
  if (timer) ctx.setPassTimings(timer.timings);

  const worldLayout = groupLayout(device, ["uniform", "uniform", "read"], 3);
  const solidLayout = groupLayout(device, ["depth", "compare"], 2);
  const fogLayout = groupLayout(device, ["depth", "compare", "tex", "sampler", "depthMs"], 3);
  const worldGroup = bindGroup(device, worldLayout, [cameraBuffer, uniformBuffer, bodyBuffer]);
  const solidGroup = bindGroup(device, solidLayout, [shadow.view, shadow.compareSampler]);
  let fogGroup: GPUBindGroup;

  const layout = (...bindGroupLayouts: GPUBindGroupLayout[]) => device.createPipelineLayout({ bindGroupLayouts });
  const depthStencil: GPUDepthStencilState = { format: depthFormat, depthWriteEnabled: true, depthCompare: "less" };
  const sceneModule = shader(common + hash + shadowPcf + lampCode + sceneCode, "Test level");
  const fogModule = shader(common + lampCode + fogCode, "Fog plane");
  const caster = device.createRenderPipeline({
    layout: layout(worldLayout),
    vertex: { module: sceneModule, entryPoint: "vsShadow" },
    depthStencil,
  });
  const solid = device.createRenderPipeline({
    layout: layout(worldLayout, solidLayout),
    vertex: { module: sceneModule, entryPoint: "vs" },
    fragment: { module: sceneModule, targets: [{ format: hdr }] },
    depthStencil,
    multisample: { count: samples },
  });
  // The first draw finds the nearest layer of the plane, the second one shades only that layer.
  const nearest = device.createRenderPipeline({
    layout: layout(worldLayout, fogLayout),
    vertex: { module: fogModule },
    fragment: { module: fogModule, entryPoint: "none", targets: [{ format: hdr, writeMask: 0 }] },
    depthStencil,
  });
  const over: GPUBlendComponent = { srcFactor: "one", dstFactor: "one-minus-src-alpha" };
  const fog = device.createRenderPipeline({
    layout: layout(worldLayout, fogLayout),
    vertex: { module: fogModule },
    fragment: { module: fogModule, entryPoint: "fs", targets: [{ format: hdr, blend: { color: over, alpha: over } }] },
    depthStencil: { ...depthStencil, depthWriteEnabled: false, depthCompare: "equal" },
  });

  let targets: GPUTexture[] = [];
  let views: Record<"color" | "depth" | "light" | "fogDepth", GPUTextureView>;
  own(() => { for (const x of [...targets, shadow, grade, timer]) x?.destroy(); });

  const keys = keyboard(canvas, signal);
  const mouse = pointer(canvas, signal);
  const touch = touchControls(document.getElementById("stick")!, document.getElementById("jump")!, signal);
  canvas.style.touchAction = "none";
  canvas.focus();
  const boom = { yaw: 0.35, pitch: 0.42, distance: 8 };
  const target: Vec3 = [player.position[0], 1, player.position[2]];
  let grab: [number, number] | undefined;
  const zoom = (factor: number) => { boom.distance = clamp(boom.distance * factor, 3, 16); };
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    zoom(Math.exp(e.deltaY * 0.001));
  }, { passive: false, signal });
  let pinch = 0; // distance between two fingers on the canvas, 0 without a pinch
  for (const type of ["touchstart", "touchmove", "touchend", "touchcancel"] as const) {
    canvas.addEventListener(type, ({ targetTouches }) => {
      const [a, b] = Array.from(targetTouches);
      const span = b ? Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) : 0;
      if (pinch && span) zoom(pinch / span);
      pinch = span;
    }, { passive: true, signal });
  }

  const axis = (plus: string[], minus: string[]) => +plus.some(keys.has) - +minus.some(keys.has);
  function walk(dt: number) {
    const right = axis(["KeyD", "ArrowRight"], ["KeyA", "ArrowLeft"]) + touch.x;
    const ahead = axis(["KeyW", "ArrowUp"], ["KeyS", "ArrowDown"]) + touch.y;
    const sin = Math.sin(boom.yaw), cos = Math.cos(boom.yaw);
    movePlayer(player, {
      x: right * cos - ahead * sin, z: -right * sin - ahead * cos,
      run: keys.has("ShiftLeft") || keys.has("ShiftRight") || touch.run, jump: keys.has("Space") || touch.jump,
    }, dt);
  }
  /** The camera follows the player. It stays between the walls and above the fog. */
  function follow(dt: number): Vec3 {
    if (mouse.press === "down" && !pinch) {
      if (grab) Object.assign(boom, orbitAngles(boom.yaw, boom.pitch, mouse.px - grab[0], mouse.py - grab[1], 0.005));
      boom.pitch = clamp(boom.pitch, 0.12, 1.4);
      grab = [mouse.px, mouse.py];
    } else grab = undefined;
    const [x, y, z] = player.position;
    [x, 1 + y * 0.4, z].forEach((goal, i) => { target[i] = damp(target[i], goal, 9, dt); });
    const inside = arena / 2 - 0.3;
    const eye = orbitEye(target, boom.yaw, boom.pitch, boom.distance);
    return [clamp(eye[0], -inside, inside), Math.max(eye[1], look.level * 2.4), clamp(eye[2], -inside, inside)];
  }

  return {
    resize(width, height) {
      for (const t of targets) t.destroy();
      const make = (format: GPUTextureFormat, sampleCount: number) => device.createTexture({
        size: [width, height], format, sampleCount, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      });
      targets = [make(hdr, samples), make(depthFormat, samples), make(hdr, 1), make(depthFormat, 1)];
      const [color, depth, light, fogDepth] = targets.map((t) => t.createView());
      views = { color, depth, light, fogDepth };
      fogGroup = bindGroup(device, fogLayout, [shadow.view, shadow.compareSampler, fluid.surface, linear, depth]);
    },
    draw(dt, time) {
      walk(dt);
      const eye = follow(dt);
      const degree = Math.PI / 180;
      const sun = orbitEye([0, 0, 0], look.azimuth * degree, look.elevation * degree, 1);
      const { viewProj, invViewProj } = view(eye, target, 50 * degree, canvas.width / canvas.height);
      const light = snapOrthoLightMatrix([-sun[0], -sun[1], -sun[2]], [0, 0, 0], shadowRadius, shadowSize);
      [viewProj, invViewProj, light].forEach((matrix, i) => device.queue.writeBuffer(cameraBuffer, i * 64, matrix));
      device.queue.writeBuffer(bodyBuffer, 0, packBodies(player.position, lampTurn += dt * look.lampSpeed));
      device.queue.writeBuffer(uniformBuffer, 0, packUniforms(Object.assign(uniforms, look, {
        player: [...player.position, pill.radius], motion: [...player.velocity, 0], sun: [...sun, 0], eye: [...eye, 0],
        dt: Math.min(dt, 1 / 30), time,
      })));
      grade.settings.exposure = look.exposure;

      const encoder = device.createCommandEncoder();
      fluid.encode(encoder, timer?.timestampWrites("fluid"));
      const drawBodies = (pass: GPURenderPassEncoder, pipeline: GPURenderPipeline, count: number) => {
        pass.setPipeline(pipeline);
        pass.setBindGroup(0, worldGroup);
        pass.draw(segments * 17 * 6, count);
      };
      shadow.encode(encoder, (pass) => drawBodies(pass, caster, bodies.length / 8 - lampCount), undefined);
      const scenePass = encoder.beginRenderPass({
        colorAttachments: [{ view: views.color, resolveTarget: views.light, clearValue: [0.3 * look.sky, 0.38 * look.sky, 0.5 * look.sky, 1], loadOp: "clear", storeOp: "discard" }],
        depthStencilAttachment: { view: views.depth, depthClearValue: 1, depthLoadOp: "clear", depthStoreOp: "store" },
        timestampWrites: timer?.timestampWrites("scene"),
      });
      scenePass.setBindGroup(1, solidGroup);
      drawBodies(scenePass, solid, bodies.length / 8);
      scenePass.end();
      const fogPass = encoder.beginRenderPass({
        colorAttachments: [{ view: views.light, loadOp: "load", storeOp: "store" }],
        depthStencilAttachment: { view: views.fogDepth, depthClearValue: 1, depthLoadOp: "clear", depthStoreOp: "discard" },
        timestampWrites: timer?.timestampWrites("fog"),
      });
      fogPass.setBindGroup(0, worldGroup);
      fogPass.setBindGroup(1, fogGroup);
      for (const pipeline of [nearest, fog]) {
        fogPass.setPipeline(pipeline);
        fogPass.draw(quads * quads * 6);
      }
      fogPass.end();
      grade.encode(encoder, views.light, context.getCurrentTexture().createView(), time);
      timer?.resolve(encoder);
      device.queue.submit([encoder.finish()]);
      timer?.read();
    },
  };
}, {
  fallback: "This scene needs WebGPU. Open it in Chrome or Edge with hardware acceleration enabled.",
  onError: (error) => console.error(error.kind, error.context ?? error.message),
  onStatus: (value) => {
    status.hidden = value !== "loading" && value !== "lost";
    document.body.dataset.status = value;
  },
  debug: () => import("./debug").then((m) => m.default),
});
Object.assign(window, { handle });
