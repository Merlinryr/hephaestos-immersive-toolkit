import { track } from "@hephaestos/kit/dom";
import { drift, orbit, parallax, pointer, type Control, type PointerState } from "@hephaestos/kit/input";
import { mount, type Scene, type SceneContext, type Status } from "@hephaestos/kit/shell";
import { bindGroup, fullscreenPass, fullscreenVS, uniformBlock } from "@hephaestos/kit/utils";
import { agx, hash, pbrNeutral, srgb } from "@hephaestos/kit/wgsl";
import ggx from "../../shaders/ggx.wgsl?raw";
import material from "../../shaders/material.wgsl?raw";
import scroll from "../../shaders/scroll.wgsl?raw";
import studio from "../../shaders/studio.wgsl?raw";
import tonemap from "../../shaders/tonemap.wgsl?raw";

const NAMES = ["time", "angle", "exposure", "w", "h", "ex", "ey", "ez", "tx", "ty", "tz", "cx", "cy", "size", "zoom"];
const HDR: GPUTextureFormat = "rgba16float";
const TARGET: [number, number, number] = [0, -0.1, 0];
const BASE: [number, number, number] = [0, 1.1, 4.2];
const head = `struct U { ${NAMES.map((n) => `${n}: f32`).join(", ")} }
@group(0) @binding(0) var<uniform> u: U;
${fullscreenVS}
${hash}`;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const hero = $<HTMLCanvasElement>("hero");

type Opts = { els: Element[]; control: (p: PointerState) => Control; place?: boolean };

const object = ({ els, control, place }: Opts) => async (ctx: SceneContext): Promise<Scene> => {
  const { device, context, canvas, format, signal, own } = ctx;
  const u = uniformBlock(NAMES);
  const p = pointer(canvas, signal);
  const ctl = control(p);
  const tr = track(els, place ? canvas : hero, signal);
  const module = (code: string) => device.createShaderModule({ code: head + code });
  const shaded = module([studio, ggx, material, scroll].join("\n"));
  const toned = module([srgb, agx, pbrNeutral, tonemap].join("\n"));
  const [shade, tone] = await Promise.all([
    device.createRenderPipelineAsync({
      layout: "auto",
      vertex: { module: shaded, entryPoint: "vs" },
      fragment: { module: shaded, entryPoint: "fs", targets: [{ format: HDR }] },
    }),
    device.createRenderPipelineAsync({
      layout: "auto",
      vertex: { module: toned, entryPoint: "vs" },
      fragment: { module: toned, entryPoint: "fs", targets: [{ format }] },
    }),
  ]);
  const buffer = device.createBuffer({ size: u.data.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  own(() => buffer.destroy());
  const shadeGroup = bindGroup(device, shade.getBindGroupLayout(0), [buffer]);
  let hdr: GPUTexture | undefined;
  let toneGroup: GPUBindGroup;
  own(() => hdr?.destroy());
  u.set("exposure", 1);
  u.set("size", 1);
  u.set("zoom", 1);

  return {
    resize(w, h) {
      hdr?.destroy();
      hdr = device.createTexture({ size: [w, h], format: HDR, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
      toneGroup = bindGroup(device, tone.getBindGroupLayout(0), [buffer, hdr.createView()]);
      u.set("w", w);
      u.set("h", h);
    },
    draw(dt, time) {
      const [slot, section] = tr.update();
      if (!place && !slot.visible) return;
      p.update(dt);
      ctl.update(dt);
      if (place) {
        const { view } = slot;
        u.set("cx", view.cx);
        u.set("cy", view.cy);
        u.set("size", Math.min(view.w * (u.data[u.offset.w] / u.data[u.offset.h]), view.h) / 2);
        u.set("angle", section.progress * Math.PI * 4);
        u.set("zoom", 1.3 - 0.5 * section.progress);
      } else u.set("angle", time * 0.8);
      const { eye, target } = ctl.camera;
      ["ex", "ey", "ez"].forEach((n, i) => u.set(n, eye[i]));
      ["tx", "ty", "tz"].forEach((n, i) => u.set(n, target[i]));
      u.set("time", time);
      device.queue.writeBuffer(buffer, 0, u.data);
      const encoder = device.createCommandEncoder();
      fullscreenPass(encoder, hdr!.createView(), shade, shadeGroup);
      fullscreenPass(encoder, context.getCurrentTexture().createView(), tone, toneGroup);
      device.queue.submit([encoder.finish()]);
    },
  };
};

let status: Status | "" = "";
const frames: number[] = [];
let last = performance.now();
const hud = $("hud");
const loop = (now: number) => {
  frames.push(now - last);
  last = now;
  if (frames.length > 60) frames.shift();
  const ms = frames.reduce((a, b) => a + b, 0) / frames.length;
  hud.textContent = `${status} · ${ms.toFixed(1)} ms · ${(1000 / ms).toFixed(0)} fps`;
  requestAnimationFrame(loop);
};
requestAnimationFrame(loop);

const onStatus = (s: Status, error?: unknown) => {
  status = s;
  document.body.dataset.status = s;
  if (error) console.error(error);
};
const tall = $("tall");
const slot = $("slot");
const inline = (id: string) => [$(id)];
mount(hero, object({ els: [slot, tall], control: (p) => parallax(p, { base: BASE, target: TARGET }), place: true }), { onStatus });
mount($<HTMLCanvasElement>("orbit"), object({ els: inline("orbit"), control: (p) => orbit(p, { target: TARGET, distance: 4.4 }) }), { onStatus });
mount($<HTMLCanvasElement>("drift"), object({ els: inline("drift"), control: () => drift({ target: TARGET, distance: 4.4 }) }), { onStatus });
