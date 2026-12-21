export type Ktx2Mode = "etc1s" | "uastc" | "raw";
export type Ktx2Level = { data: Uint8Array; uncompressedByteLength: number };
export type Ktx2 = {
  vkFormat: number;
  typeSize: number;
  width: number;
  height: number;
  depth: number;
  layers: number;
  faces: number;
  levelCount: number;
  supercompression: number;
  colorModel: number;
  srgb: boolean;
  mode: Ktx2Mode;
  levels: Ktx2Level[];
};
export type Ktx2Transcoder = (ktx: Ktx2, format: GPUTextureFormat) => Promise<Uint8Array[]>;
export type Ktx2Options = { transcoder?: Ktx2Transcoder; srgb?: boolean; label?: string };

const ID = [0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a];
const MODEL_ETC1S = 163;
const MODEL_UASTC = 166;
const SRGB_TRANSFER = 2;

const VK: Record<number, GPUTextureFormat> = {
  37: "rgba8unorm", 43: "rgba8unorm-srgb",
  133: "bc1-rgba-unorm", 134: "bc1-rgba-unorm-srgb",
  137: "bc3-rgba-unorm", 138: "bc3-rgba-unorm-srgb",
  145: "bc7-rgba-unorm", 146: "bc7-rgba-unorm-srgb",
  147: "etc2-rgb8unorm", 148: "etc2-rgb8unorm-srgb",
  151: "etc2-rgba8unorm", 152: "etc2-rgba8unorm-srgb",
  157: "astc-4x4-unorm", 158: "astc-4x4-unorm-srgb",
};

export function parseKtx2(buffer: ArrayBuffer | Uint8Array): Ktx2 {
  const u8 = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  if (u8.byteLength < 80 || ID.some((b, i) => u8[i] !== b)) throw new Error("ktx2: bad identifier");
  const v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const u32 = (o: number) => v.getUint32(o, true);
  const u64 = (o: number) => u32(o) + u32(o + 4) * 2 ** 32;
  const [vkFormat, typeSize, width, height, depth, layers, faces, levelCount, supercompression] = [12, 16, 20, 24, 28, 32, 36, 40, 44].map(u32);
  const dfd = u32(48);
  const levels: Ktx2Level[] = [];
  for (let i = 0; i < Math.max(1, levelCount); i++) {
    const o = 80 + i * 24;
    if (o + 24 > u8.byteLength) throw new Error("ktx2: truncated level index");
    const off = u64(o);
    const len = u64(o + 8);
    if (off + len > u8.byteLength) throw new Error(`ktx2: level ${i} out of range`);
    levels.push({ data: u8.subarray(off, off + len), uncompressedByteLength: u64(o + 16) });
  }
  if (dfd + 16 > u8.byteLength) throw new Error("ktx2: truncated DFD");
  const colorModel = u8[dfd + 12];
  const mode: Ktx2Mode = colorModel === MODEL_ETC1S ? "etc1s" : colorModel === MODEL_UASTC ? "uastc" : "raw";
  return { vkFormat, typeSize, width, height, depth, layers, faces, levelCount, supercompression, colorModel, srgb: u8[dfd + 14] === SRGB_TRANSFER, mode, levels };
}

export function pickCompressedFormat(device: GPUDevice, srgb = true): GPUTextureFormat {
  const f = device.features;
  const s = srgb ? "-srgb" : "";
  if (f.has("texture-compression-bc")) return `bc7-rgba-unorm${s}` as GPUTextureFormat;
  if (f.has("texture-compression-astc")) return `astc-4x4-unorm${s}` as GPUTextureFormat;
  if (f.has("texture-compression-etc2")) return `etc2-rgba8unorm${s}` as GPUTextureFormat;
  return `rgba8unorm${s}` as GPUTextureFormat;
}

const blockBytes = (format: GPUTextureFormat) => (format.startsWith("rgba8") ? 0 : /^(bc1|etc2-rgb8)/.test(format) ? 8 : 16);

export function levelLayout(width: number, height: number, format: GPUTextureFormat, level: number) {
  const w = Math.max(1, width >> level);
  const h = Math.max(1, height >> level);
  const bb = blockBytes(format);
  if (!bb) return { w, h, bytesPerRow: w * 4, rowsPerImage: h, size: w * h * 4 };
  const bw = Math.ceil(w / 4);
  const bh = Math.ceil(h / 4);
  return { w: bw * 4, h: bh * 4, bytesPerRow: bw * bb, rowsPerImage: bh, size: bw * bh * bb };
}

export function ktx2GpuByteSize(width: number, height: number, format: GPUTextureFormat, levels: number) {
  let total = 0;
  for (let l = 0; l < levels; l++) total += levelLayout(width, height, format, l).size;
  return total;
}

export async function loadKtx2Texture(device: GPUDevice, buffer: ArrayBuffer | Uint8Array, { transcoder, srgb, label = "ktx2" }: Ktx2Options = {}) {
  const ktx = parseKtx2(buffer);
  let format: GPUTextureFormat;
  let data: Uint8Array[];
  if (ktx.mode === "raw") {
    format = VK[ktx.vkFormat];
    if (!format) throw new Error(`${label}: unsupported vkFormat ${ktx.vkFormat}`);
    if (ktx.supercompression) throw new Error(`${label}: supercompression ${ktx.supercompression} needs a transcoder`);
    data = ktx.levels.map((l) => l.data);
  } else {
    if (!transcoder) throw new Error(`${label}: ${ktx.mode} needs a Basis transcoder`);
    format = pickCompressedFormat(device, srgb ?? ktx.srgb);
    data = await transcoder(ktx, format);
  }
  const layers = Math.max(1, ktx.layers) * ktx.faces;
  const texture = device.createTexture({
    label,
    format,
    size: [ktx.width, Math.max(1, ktx.height), layers],
    mipLevelCount: data.length,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  data.forEach((bytes, mipLevel) => {
    const { w, h, bytesPerRow, rowsPerImage } = levelLayout(ktx.width, Math.max(1, ktx.height), format, mipLevel);
    device.queue.writeTexture({ texture, mipLevel }, bytes as Uint8Array<ArrayBuffer>, { bytesPerRow, rowsPerImage }, [w, h, layers]);
  });
  return texture;
}
