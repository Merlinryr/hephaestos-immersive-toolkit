import { BIN_VERTEX_LAYOUT, unpackBinPosition, uploadBinMesh } from "@hephaestos/kit/assets/mesh";
import { parseGraph, type Graph } from "@hephaestos/kit/graph";
import { createBloom } from "@hephaestos/kit/passes/bloom";
import { createGrade } from "@hephaestos/kit/passes/grade";
import type { Scene, SceneContext } from "@hephaestos/kit/shell";
import { createParticles } from "@hephaestos/kit/sim/particles";
import { bindGroup, uniformBlock } from "@hephaestos/kit/utils";
import { hash, noise } from "@hephaestos/kit/wgsl";
import json from "./scene.json";
import bar from "./shaders/bar.wgsl?raw";
import ggx from "./shaders/ggx.wgsl?raw";
import studio from "./shaders/studio.wgsl?raw";
import { NAMES, values, type Drive, type Values } from "./uniforms.ts";

const STEPS = ["WriteUniforms", "Shade", "Embers", "Bloom", "Grade"];
const HDR: GPUTextureFormat = "rgba16float";
const DEPTH: GPUTextureFormat = "depth24plus";
const SAMPLES = 4;
const CODE = `struct U { ${NAMES.map((n) => `${n}: f32`).join(", ")} }
${[hash, noise, unpackBinPosition, studio, ggx, bar].join("\n")}`;

export type Settings = typeof json.settings;

export class Forge implements Scene {
  private u = uniformBlock([...NAMES]);
  private buffer: GPUBuffer;
  private groups: GPUBindGroup[];
  private bloom;
  private grade;
  private embers;
  private targets: GPUTexture[] = [];
  private views: GPUTextureView[] = [];
  private aspect = 1;
  private now!: Values;

  private constructor(
    private ctx: SceneContext,
    private graph: Graph,
    private mesh: ReturnType<typeof uploadBinMesh>,
    private pipelines: GPURenderPipeline[],
    private drive: Drive,
  ) {
    const { device, format, own } = ctx;
    const s = graph.settings as Settings;
    this.buffer = device.createBuffer({ size: this.u.data.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.groups = pipelines.map((p) => bindGroup(device, p.getBindGroupLayout(0), [this.buffer]));
    this.bloom = createBloom(device, { format: HDR });
    this.grade = createGrade(device, { format, tonemap: "neutral" });
    this.embers = createParticles(device, { capacity: 420, settings: { gravity: [0, -0.06], drag: 0.9, curl: 0.08, size: 0.0045 } });
    for (const pass of [this.bloom, this.grade, this.embers]) own(() => pass.destroy());
    own(() => {
      for (const r of [this.buffer, mesh.vertexBuffer, mesh.indexBuffer, ...this.targets]) r.destroy();
    });
    this.configure(s);
  }

  static async create(ctx: SceneContext, bin: ArrayBuffer, drive: Drive) {
    const { device } = ctx;
    const graph = parseGraph(json, STEPS);
    ctx.setGraph(graph);
    const module = ctx.shader(CODE, "bar");
    const pipeline = (vertex: GPUVertexState, entryPoint: string, depth: Partial<GPUDepthStencilState>) =>
      device.createRenderPipelineAsync({
        layout: "auto",
        vertex,
        fragment: { module, entryPoint, targets: [{ format: HDR }] },
        depthStencil: { format: DEPTH, depthWriteEnabled: true, depthCompare: "less", ...depth },
        multisample: { count: SAMPLES },
      });
    const pipelines = await Promise.all([
      pipeline({ module, entryPoint: "bar", buffers: [BIN_VERTEX_LAYOUT] }, "shade", {}),
      pipeline({ module, entryPoint: "backVs" }, "back", { depthWriteEnabled: false, depthCompare: "less-equal" }),
    ]);
    return new Forge(ctx, graph, uploadBinMesh(device, bin, "bar"), pipelines, drive);
  }

  private configure({ bloom, threshold, exposure, vignette, grain }: Settings) {
    Object.assign(this.bloom.settings, { intensity: bloom, threshold });
    Object.assign(this.grade.settings, { exposure, vignette, grain });
  }

  resize(w: number, h: number) {
    for (const t of this.targets) t.destroy();
    const { RENDER_ATTACHMENT, TEXTURE_BINDING } = GPUTextureUsage;
    const target = (format: GPUTextureFormat, sampleCount: number, usage: number) =>
      this.ctx.device.createTexture({ size: [w, h], format, sampleCount, usage });
    this.targets = [
      target(HDR, 1, RENDER_ATTACHMENT | TEXTURE_BINDING),
      target(HDR, 1, RENDER_ATTACHMENT | TEXTURE_BINDING),
      target(HDR, SAMPLES, RENDER_ATTACHMENT),
      target(DEPTH, SAMPLES, RENDER_ATTACHMENT),
    ];
    this.views = this.targets.map((t) => t.createView());
    this.aspect = w / h;
    for (const pass of [this.bloom, this.grade, this.embers]) pass.resize(w, h);
  }

  draw(dt: number, time: number) {
    const { device, context } = this.ctx;
    const s = this.graph.settings as Settings;
    this.configure(s);
    for (const { name } of this.graph.stages.update) {
      switch (name) {
        case "WriteUniforms": {
          this.now = values(this.drive(dt, time), this.aspect, this.mesh, s);
          for (const n of NAMES) this.u.set(n, this.now[n]);
          device.queue.writeBuffer(this.buffer, 0, this.u.data);
          break;
        }
      }
    }
    const { views, now } = this;
    const heat = Math.max(0, now.celsius - 700) / 500;
    let [src, dst] = views;
    const encoder = device.createCommandEncoder();
    for (const { name, timeScale } of this.graph.stages.draw) {
      switch (name) {
        case "Shade": {
          const pass = encoder.beginRenderPass({
            colorAttachments: [{ view: views[2], resolveTarget: src, loadOp: "clear", storeOp: "discard" }],
            depthStencilAttachment: { view: views[3], depthClearValue: 1, depthLoadOp: "clear", depthStoreOp: "discard" },
          });
          pass.setPipeline(this.pipelines[0]);
          pass.setBindGroup(0, this.groups[0]);
          pass.setVertexBuffer(0, this.mesh.vertexBuffer);
          pass.setIndexBuffer(this.mesh.indexBuffer, "uint32");
          pass.drawIndexed(this.mesh.indexCount);
          pass.setPipeline(this.pipelines[1]);
          pass.setBindGroup(0, this.groups[1]);
          pass.draw(3);
          pass.end();
          break;
        }
        case "Embers":
          if (heat <= 0 || s.embers <= 0) break;
          Object.assign(this.embers.settings, { emitter: [now.cx / 2 + 0.5, 0.5 - now.cy / 2], spread: now.size * 0.16, intensity: s.embers * heat });
          this.embers.encode(encoder, src, dst, { dt, time, timeScale });
          [src, dst] = [dst, src];
          break;
        case "Bloom":
          this.bloom.encode(encoder, src, dst);
          [src, dst] = [dst, src];
          break;
        case "Grade":
          this.grade.encode(encoder, src, context.getCurrentTexture().createView(), time);
          break;
      }
    }
    device.queue.submit([encoder.finish()]);
  }
}
