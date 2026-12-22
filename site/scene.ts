import { BIN_VERTEX_LAYOUT, encodeBinMesh, unpackBinPosition, uploadBinMesh } from "hephaestos-core/assets/mesh";
import type { View } from "hephaestos-core/dom";
import { parseGraph, type Graph } from "hephaestos-core/graph";
import { createBloom } from "hephaestos-core/passes/bloom";
import { createGrade } from "hephaestos-core/passes/grade";
import type { Scene, SceneContext } from "hephaestos-core/shell";
import { createParticles } from "hephaestos-core/sim/particles";
import { bindGroup, uniformBlock } from "hephaestos-core/utils";
import { hash, noise } from "hephaestos-core/wgsl";
import { ringMesh, VIEW } from "./ring.ts";
import json from "./scene.json";
import ggx from "./shaders/ggx.wgsl?raw";
import ring from "./shaders/ring.wgsl?raw";
import studio from "./shaders/studio.wgsl?raw";

// place is the slot in clip space; front is the height of the quench on the ring
export type Pose = { place: Pick<View, "cx" | "cy" | "w" | "h">; yaw: number; pitch: number; front: number; embers: number };
export type Drive = (dt: number, time: number) => Pose;

const NAMES = [
  "cx", "cy", "size", "aspect", "cyaw", "syaw", "cpitch", "spitch",
  "front", "emission", "minx", "miny", "minz", "maxx", "maxy", "maxz",
] as const;

const STEPS = ["WriteUniforms", "Shade", "Embers", "Bloom", "Grade"];
const HDR: GPUTextureFormat = "rgba16float";
const DEPTH: GPUTextureFormat = "depth24plus";
const SAMPLES = 4;
const CODE = `struct U { ${NAMES.map((n) => `${n}: f32`).join(", ")} }
${[hash, noise, unpackBinPosition, studio, ggx, ring].join("\n")}`;

type Settings = typeof json.settings;

export class Ring implements Scene {
  private u = uniformBlock([...NAMES]);
  private buffer: GPUBuffer;
  private groups: GPUBindGroup[];
  private bloom;
  private grade;
  private embers;
  private targets: GPUTexture[] = [];
  private views: GPUTextureView[] = [];
  private aspect = 1;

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

  static async create(ctx: SceneContext, drive: Drive) {
    const { device } = ctx;
    const graph = parseGraph(json, STEPS);
    ctx.setGraph(graph);
    const module = ctx.shader(CODE, "ring");
    const pipeline = (vertex: GPUVertexState, entryPoint: string, depth: Partial<GPUDepthStencilState>) =>
      device.createRenderPipelineAsync({
        layout: "auto",
        vertex,
        fragment: { module, entryPoint, targets: [{ format: HDR }] },
        depthStencil: { format: DEPTH, depthWriteEnabled: true, depthCompare: "less", ...depth },
        multisample: { count: SAMPLES },
      });
    const pipelines = await Promise.all([
      pipeline({ module, entryPoint: "ring", buffers: [BIN_VERTEX_LAYOUT] }, "shade", {}),
      pipeline({ module, entryPoint: "backVs" }, "back", { depthWriteEnabled: false, depthCompare: "less-equal" }),
    ]);
    return new Ring(ctx, graph, uploadBinMesh(device, encodeBinMesh(ringMesh()), "ring"), pipelines, drive);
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
    const { views, aspect, mesh: { min, max } } = this;
    const { place, yaw, pitch, front, embers } = this.drive(dt, time);
    const size = Math.min(place.w * aspect, place.h) / VIEW;
    for (const { name } of this.graph.stages.update) {
      switch (name) {
        case "WriteUniforms": {
          const values: Record<(typeof NAMES)[number], number> = {
            cx: place.cx, cy: place.cy, size, aspect,
            cyaw: Math.cos(yaw), syaw: Math.sin(yaw), cpitch: Math.cos(pitch), spitch: Math.sin(pitch),
            front, emission: s.emission,
            minx: min[0], miny: min[1], minz: min[2], maxx: max[0], maxy: max[1], maxz: max[2],
          };
          for (const n of NAMES) this.u.set(n, values[n]);
          device.queue.writeBuffer(this.buffer, 0, this.u.data);
          break;
        }
      }
    }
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
          if (embers * s.embers < 0.01) break;
          Object.assign(this.embers.settings, { emitter: [place.cx / 2 + 0.5, 0.5 - place.cy / 2 + size * 0.12], spread: size * 0.16, intensity: s.embers * embers });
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
