import { parseGraph, type Graph } from "@hephaestos/kit/graph";
import type { SceneContext, Scene } from "@hephaestos/kit/shell";
import { bindGroup, fullscreenPass, fullscreenVS, snapRate, uniformBlock } from "@hephaestos/kit/utils";
import { agx, hash, pbrNeutral, srgb } from "@hephaestos/kit/wgsl";
import ggx from "../../shaders/ggx.wgsl?raw";
import material from "../../shaders/material.wgsl?raw";
import sceneSrc from "../../shaders/scene.wgsl?raw";
import studio from "../../shaders/studio.wgsl?raw";
import tonemap from "../../shaders/tonemap.wgsl?raw";

const STEPS = ["WriteUniforms", "Shade", "Tonemap"];
const NAMES = ["time", "angle", "exposure", "w", "h"];
const HDR: GPUTextureFormat = "rgba16float";
const FPS = 60;
const TONEMAPPERS: Record<string, number> = { agx: 0, neutral: 1 };

const head = `struct U { ${NAMES.map((n) => `${n}: f32`).join(", ")} }
@group(0) @binding(0) var<uniform> u: U;
${fullscreenVS}
${hash}`;

type Settings = { exposure: number; rotationSpeed: number; loopFrames: number; tonemap: string };

export class Studio implements Scene {
  private u = uniformBlock(NAMES);
  private buffer: GPUBuffer;
  private shadeGroup: GPUBindGroup;
  private toneGroup!: GPUBindGroup;
  private hdr?: GPUTexture;
  private settings: Settings;

  private constructor(
    private ctx: SceneContext,
    private graph: Graph,
    private shade: GPURenderPipeline,
    private tone: GPURenderPipeline,
  ) {
    const { device, own } = ctx;
    this.settings = graph.settings as Settings;
    this.buffer = device.createBuffer({ size: this.u.data.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.shadeGroup = bindGroup(device, shade.getBindGroupLayout(0), [this.buffer]);
    own(() => this.buffer.destroy());
    own(() => this.hdr?.destroy());
  }

  static async create(ctx: SceneContext, json: unknown) {
    const { device, format } = ctx;
    const graph = parseGraph(json, STEPS);
    ctx.setGraph(graph);
    const shaded = ctx.shader(head + [studio, ggx, material, sceneSrc].join("\n"), "studio");
    const toned = ctx.shader(head + [srgb, agx, pbrNeutral, tonemap].join("\n"), "tonemap");
    const tonemapper = TONEMAPPERS[(graph.settings as Settings).tonemap] ?? 0;
    const [shade, tone] = await Promise.all([
      device.createRenderPipelineAsync({
        layout: "auto",
        vertex: { module: shaded, entryPoint: "vs" },
        fragment: { module: shaded, entryPoint: "fs", targets: [{ format: HDR }] },
      }),
      device.createRenderPipelineAsync({
        layout: "auto",
        vertex: { module: toned, entryPoint: "vs" },
        fragment: { module: toned, entryPoint: "fs", targets: [{ format }], constants: { TONEMAP: tonemapper } },
      }),
    ]);
    return new Studio(ctx, graph, shade, tone);
  }

  resize(w: number, h: number) {
    this.hdr?.destroy();
    this.hdr = this.ctx.device.createTexture({
      size: [w, h],
      format: HDR,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    });
    this.toneGroup = bindGroup(this.ctx.device, this.tone.getBindGroupLayout(0), [this.buffer, this.hdr.createView()]);
    this.u.set("w", w);
    this.u.set("h", h);
  }

  draw(_dt: number, time: number) {
    const { device, context } = this.ctx;
    const { exposure, rotationSpeed, loopFrames } = this.settings;
    for (const { name, timeScale } of this.graph.stages.update) {
      switch (name) {
        case "WriteUniforms": {
          const rate = snapRate(rotationSpeed * timeScale, loopFrames / FPS);
          this.u.set("time", time * timeScale);
          this.u.set("angle", rate * time);
          this.u.set("exposure", exposure);
          device.queue.writeBuffer(this.buffer, 0, this.u.data);
          break;
        }
      }
    }
    const encoder = device.createCommandEncoder();
    for (const { name } of this.graph.stages.draw) {
      switch (name) {
        case "Shade":
          fullscreenPass(encoder, this.hdr!.createView(), this.shade, this.shadeGroup);
          break;
        case "Tonemap":
          fullscreenPass(encoder, context.getCurrentTexture().createView(), this.tone, this.toneGroup);
          break;
      }
    }
    device.queue.submit([encoder.finish()]);
  }
}
