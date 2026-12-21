export type SlotStatus = "free" | "resolved" | "mapping";
interface Slot { buffer: GPUBuffer; status: SlotStatus; names: string[] }

export const ticksToMs = (ticks: BigInt64Array, names: string[]) =>
  Object.fromEntries(names.map((n, i) => [n, Math.max(0, Number(ticks[2 * i + 1] - ticks[2 * i])) / 1e6]));

export interface GpuTimer {
  readonly supported: boolean;
  readonly timings: Record<string, number>;
  timestampWrites(name: string): GPURenderPassTimestampWrites | undefined;
  measure(encoder: GPUCommandEncoder, name: string, fn: () => void): void;
  resolve(encoder: GPUCommandEncoder): void;
  read(): void;
  destroy(): void;
}

// GPUBufferUsage values, inlined to keep module evaluation free of browser globals
const MAP_READ = 1, COPY_SRC = 4, COPY_DST = 8, QUERY_RESOLVE = 0x200;

// results arrive 1-2 frames late through a ring of staging buffers; nothing waits on the GPU
export function createGpuTimer(device: GPUDevice, maxPasses = 16, ring = 3): GpuTimer {
  const timings: Record<string, number> = {};
  if (!device.features.has("timestamp-query")) {
    return { supported: false, timings, timestampWrites: () => undefined, measure: (_e, _n, fn) => fn(), resolve() {}, read() {}, destroy() {} };
  }
  const size = maxPasses * 2 * 8;
  const querySet = device.createQuerySet({ type: "timestamp", count: maxPasses * 2 });
  const resolveBuffer = device.createBuffer({ size, usage: QUERY_RESOLVE | COPY_SRC });
  const slots: Slot[] = Array.from({ length: ring }, () => ({ buffer: device.createBuffer({ size, usage: MAP_READ | COPY_DST }), status: "free", names: [] }));
  let names: string[] = [];
  const alloc = (name: string) => (names.length < maxPasses ? names.push(name) - 1 : -1);
  const empty = (encoder: GPUCommandEncoder, timestampWrites: GPUComputePassTimestampWrites) => encoder.beginComputePass({ timestampWrites }).end();
  return {
    supported: true,
    timings,
    timestampWrites(name) {
      const i = alloc(name);
      return i < 0 ? undefined : { querySet, beginningOfPassWriteIndex: 2 * i, endOfPassWriteIndex: 2 * i + 1 };
    },
    measure(encoder, name, fn) {
      const i = alloc(name);
      if (i >= 0) empty(encoder, { querySet, beginningOfPassWriteIndex: 2 * i });
      fn();
      if (i >= 0) empty(encoder, { querySet, endOfPassWriteIndex: 2 * i + 1 });
    },
    resolve(encoder) {
      const slot = slots.find((s) => s.status === "free");
      if (names.length && slot) {
        encoder.resolveQuerySet(querySet, 0, names.length * 2, resolveBuffer, 0);
        encoder.copyBufferToBuffer(resolveBuffer, 0, slot.buffer, 0, names.length * 16);
        Object.assign(slot, { status: "resolved", names });
      }
      names = [];
    },
    read() {
      for (const slot of slots) {
        if (slot.status !== "resolved") continue;
        slot.status = "mapping";
        slot.buffer.mapAsync(MAP_READ).then(() => {
          Object.assign(timings, ticksToMs(new BigInt64Array(slot.buffer.getMappedRange(), 0, slot.names.length * 2), slot.names));
          slot.buffer.unmap();
          slot.status = "free";
        }, () => void (slot.status = "free"));
      }
    },
    destroy() { querySet.destroy(); resolveBuffer.destroy(); for (const s of slots) s.buffer.destroy(); },
  };
}
