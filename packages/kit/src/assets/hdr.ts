export type Hdr = { width: number; height: number; data: Uint16Array<ArrayBuffer> };

const f32 = new Float32Array(1);
const u32 = new Uint32Array(f32.buffer);

export function toHalf(x: number) {
  f32[0] = x === x ? Math.min(Math.max(x, -65504), 65504) : 0;
  const b = u32[0];
  const s = (b >>> 16) & 0x8000;
  const e = ((b >>> 23) & 0xff) - 112;
  const m = b & 0x7fffff;
  if (e <= 0) return e < -10 ? s : s | ((((m | 0x800000) >> (1 - e)) + 0x1000) >> 13);
  return s | ((e << 10) + ((m + 0x1000) >> 13));
}

export function parseHdr(buffer: ArrayBuffer | Uint8Array): Hdr {
  const u8 = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let p = 0;
  const line = () => {
    const start = p;
    while (p < u8.length && u8[p] !== 10) p++;
    if (p >= u8.length) throw new Error("hdr: truncated header");
    return String.fromCharCode(...u8.subarray(start, p++));
  };
  const magic = line();
  if (!magic.startsWith("#?RADIANCE") && !magic.startsWith("#?RGBE")) throw new Error("hdr: bad magic");
  for (let l = line(); l !== ""; l = line())
    if (l.startsWith("FORMAT=") && l !== "FORMAT=32-bit_rle_rgbe") throw new Error(`hdr: unsupported ${l}`);
  const res = /^-Y (\d+) \+X (\d+)$/.exec(line().trim());
  if (!res) throw new Error("hdr: unsupported resolution line");
  const height = +res[1];
  const width = +res[2];
  const rgbe = new Uint8Array(width * height * 4);
  const need = (n: number) => {
    if (p + n > u8.length) throw new Error("hdr: truncated scanline");
  };
  for (let y = 0; y < height; y++) {
    const row = y * width * 4;
    if (width >= 8 && width < 0x8000 && p + 4 <= u8.length && u8[p] === 2 && u8[p + 1] === 2 && ((u8[p + 2] << 8) | u8[p + 3]) === width) {
      p += 4;
      for (let c = 0; c < 4; c++)
        for (let x = 0; x < width; ) {
          need(1);
          let n = u8[p++];
          const run = n > 128;
          if (run) n -= 128;
          if (!n || x + n > width) throw new Error("hdr: bad RLE run");
          need(run ? 1 : n);
          for (let i = 0; i < n; i++, x++) rgbe[row + x * 4 + c] = run ? u8[p] : u8[p + i];
          p += run ? 1 : n;
        }
      continue;
    }
    for (let x = 0, shift = 0; x < width; ) {
      need(4);
      const o = row + x * 4;
      if (u8[p] === 1 && u8[p + 1] === 1 && u8[p + 2] === 1) {
        if (!x) throw new Error("hdr: RLE repeat without previous pixel");
        const n = u8[p + 3] << shift;
        if (x + n > width) throw new Error("hdr: bad RLE run");
        for (let i = 0; i < n; i++, x++) rgbe.copyWithin(row + x * 4, o - 4, o);
        shift += 8;
      } else {
        rgbe.set(u8.subarray(p, p + 4), o);
        x++;
        shift = 0;
      }
      p += 4;
    }
  }
  const data = new Uint16Array(width * height * 4);
  for (let i = 0; i < rgbe.length; i += 4) {
    const e = rgbe[i + 3];
    const f = e ? 2 ** (e - 136) : 0;
    data[i] = toHalf(rgbe[i] * f);
    data[i + 1] = toHalf(rgbe[i + 1] * f);
    data[i + 2] = toHalf(rgbe[i + 2] * f);
    data[i + 3] = 0x3c00;
  }
  return { width, height, data };
}

export function uploadHdrTexture(device: GPUDevice, buffer: ArrayBuffer | Uint8Array, { label = "hdr", usage = 0 }: { label?: string; usage?: number } = {}) {
  const { width, height, data } = parseHdr(buffer);
  const texture = device.createTexture({
    label,
    format: "rgba16float",
    size: [width, height],
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | usage,
  });
  device.queue.writeTexture({ texture }, data, { bytesPerRow: width * 8 }, [width, height]);
  return texture;
}
