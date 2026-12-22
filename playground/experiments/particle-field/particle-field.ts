import { mount } from "hephaestos-core/shell";
import { clamp, damp, orbitAngles, pointer } from "hephaestos-core/input";
import { createBloom, createGpuTimer } from "hephaestos-core/passes";
import { additive, bindGroup, fullscreenPass, fullscreenPipeline, groupLayout } from "hephaestos-core/utils";
import { hash, srgb } from "hephaestos-core/wgsl";
import { applySettings, curve, settings, state, status, still, uniforms } from "./controls";
import { count, createSimulation, latticeSize, params } from "./simulation";
import grain from "./grain.wgsl?raw";
import finish from "./finish.wgsl?raw";

const width = 3840, height = 2160;
const pixels = width * height;
const debug = new URLSearchParams(location.search).has("debug");
const stage = document.getElementById("stage")!;

mount(stage, (ctx) => {
  const { device, canvas, context, format, shader, signal, own } = ctx;
  const { data, offset } = uniforms;
  const mouse = pointer(canvas, signal);
  canvas.style.touchAction = "none";
  const uniform = device.createBuffer({ size: data.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const linear = device.createSampler({ minFilter: "linear", magFilter: "linear" });
  const simulation = createSimulation(ctx, uniform, linear);
  const hdrFormat = device.features.has("rg11b10ufloat-renderable") ? "rg11b10ufloat" : "rgba16float";
  const module = shader(params + grain, "Point optics");
  const points = device.createRenderPipeline({
    layout: "auto",
    vertex: { module },
    fragment: { module, targets: [{ format: hdrFormat, blend: additive }] },
    primitive: { topology: "triangle-strip" },
  });
  const particles = bindGroup(device, points.getBindGroupLayout(0), [uniform, simulation.grains]);
  const bloom = createBloom(device, { composite: false, threshold: 0.12, knee: 0.12, levels: 5 });
  const layout = groupLayout(device, ["uniform", "tex", "tex", "sampler"], GPUShaderStage.FRAGMENT);
  const composite = fullscreenPipeline(device, layout, hash + srgb + params + finish, [{ format }]);
  const timer = debug ? createGpuTimer(device) : undefined;
  const stats = { frames: 0, timings: timer?.timings, hdrFormat };
  if (timer) {
    ctx.setPassTimings(timer.timings);
    Object.defineProperty(stats, "rotation", { get: () => [yaw, pitch], enumerable: false });
    Object.assign(globalThis, { particleStats: stats });
    own(() => Reflect.deleteProperty(globalThis, "particleStats"));
  }
  let hdr: GPUTexture, view: GPUTextureView, group: GPUBindGroup;
  own(() => {
    timer?.destroy();
    uniform.destroy();
    hdr?.destroy();
    bloom.destroy();
  });

  let mode = state.mode, progress = +(mode === "earth"), phase = progress, rate = 0;
  let time = 0, yaw = 0.21, pitch = 0.32, spinYaw = 0, spinPitch = 0, wake = 0, revision = -1;

  function render(target: GPUCanvasContext, dt: number) {
    const { width: w, height: h } = target.canvas;
    if (hdr?.width !== w || hdr?.height !== h) {
      hdr?.destroy();
      hdr = device.createTexture({
        size: [w, h], format: hdrFormat, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      });
      view = hdr.createView();
      const step = h > 1350 ? 2 : 1;
      bloom.resize(Math.ceil(w / step), Math.ceil(h / step));
      group = bindGroup(device, layout, [uniform, view, bloom.view!, linear]);
      data.set([w, h]);
    }
    data.set([time, dt, phase, yaw, pitch], offset.time);
    device.queue.writeBuffer(uniform, 0, data);
    const encoder = device.createCommandEncoder();
    const compute = encoder.beginComputePass({ timestampWrites: timer?.timestampWrites("field") });
    simulation.step(compute, wake > 0 && dt > 0 && phase < 1);
    compute.end();
    const draw = encoder.beginRenderPass({
      colorAttachments: [{ view, loadOp: "clear", storeOp: "store" }],
      timestampWrites: timer?.timestampWrites("particles"),
    });
    draw.setPipeline(points);
    draw.setBindGroup(0, particles);
    const links = phase < 0.17 && data[offset.lattice] > 0 ? 2 * latticeSize : 0;
    draw.draw(4, count + links);
    draw.end();
    const output = target.getCurrentTexture().createView();
    const light = () => bloom.encode(encoder, view, output);
    const grade = () => fullscreenPass(encoder, output, composite, group);
    if (timer) {
      timer.measure(encoder, "bloom", light);
      timer.measure(encoder, "display", grade);
      timer.resolve(encoder);
    } else {
      light();
      grade();
    }
    device.queue.submit([encoder.finish()]);
    timer?.read();
  }

  still.render = async () => {
    const image = new OffscreenCanvas(width, height);
    const output = image.getContext("webgpu")!;
    output.configure({ device, format });
    try {
      render(output, 0);
      return await image.convertToBlob();
    } finally {
      output.unconfigure();
    }
  };
  own(() => void (still.render = undefined));

  return {
    resize() { revision = -1; },
    draw(delta) {
      const paused = state.playback === "paused";
      if (paused && revision === state.revision) return;
      revision = state.revision;
      const dt = paused ? 0 : delta;
      const aspect = canvas.width / canvas.height;
      mouse.update(delta);
      const pressed = mouse.press === "down";
      const vx = clamp(mouse.vx * aspect, -3, 3), vy = clamp(-mouse.vy, -3, 3);
      if (pressed || Math.abs(vx) + Math.abs(vy) > 0.003) wake = 3.2;
      else wake = Math.max(0, wake - dt);
      time = (time + dt * settings.flow) % (200 * Math.PI);
      const goal = +(state.mode === "earth");
      rate = damp(rate, Math.sign(goal - progress) / settings.duration, 16, dt);
      progress = paused && mode !== state.mode ? goal : clamp(progress + rate * dt, 0, 1);
      if (progress === goal) rate = 0;
      phase = curve.ease(progress);
      if (mode !== state.mode && state.mode === "earth") [yaw, pitch, spinYaw, spinPitch] = [0.21, 0.32, 0, 0];
      mode = state.mode;
      const dragging = pressed && mode === "earth";
      if (dragging) [spinYaw, spinPitch] = [vx * settings.drag, -vy * settings.drag];
      else {
        const keep = settings.inertia > 0 ? Math.exp(-dt / settings.inertia) : 0;
        spinYaw *= keep;
        spinPitch *= keep;
      }
      ({ yaw, pitch } = orbitAngles(yaw, pitch, spinYaw - (dragging ? 0 : settings.spin), spinPitch, dt));
      yaw %= 2 * Math.PI;
      data.set([mouse.x * aspect, -mouse.y, vx, vy], offset.x);
      data[offset.press] = +pressed;
      applySettings();
      render(context, dt);
      stats.frames++;
    },
  };
}, {
  finePixels: pixels, coarsePixels: pixels, maxDelta: 1 / 30, adaptive: false,
  fallback: "This experiment needs WebGPU. Open it in a browser with hardware acceleration enabled.",
  onError: (error) => console.error(error.kind, error.context ?? error.message),
  onStatus: status,
  debug: () => import("./debug").then((m) => m.default),
});
