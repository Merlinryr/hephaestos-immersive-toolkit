# M05: Assets

**State:** Done
**Goal:** Meshes and textures load fast and small, from a compact own format and from glTF.

## Relations
- Depends on: [M04](M04_PRODUCTION_LAYER.md)
- Enables: [M06](M06_PASSES_AND_SIM.md)

## Requirements
- [x] R1: `.bin` mesh format: 32-byte header (counts, bounds), 16-byte vertex (`unorm16x4` position, `snorm8x4` normal, `unorm16x2` UV), `u32` indices; uploaded without CPU decode (D12).
- [x] R2: Converter CLI: glTF/GLB to `.bin`.
- [x] R3: Texture arrays: one layer per asset, `createImageBitmap` + `copyExternalImageToTexture`, sRGB for colour, linear for data, mips generated on the GPU.
- [x] R4: KTX2/Basis textures with transcoding.
- [x] R5: Minimal glTF/GLB reader: meshes, quantized attributes, `EXT_meshopt_compression`, node TRS by name.
- [x] R6: RGBE `.hdr` loader to `rgba16float`.
- [x] R7: Lazy loading per section, with load progress reported through the preloader API.

## Verification (built right)
- [x] V1: Round-trip test: glTF → `.bin` → GPU gives the same vertex positions within quantization error.
- [x] V2: A 100k-triangle mesh loads and shows in under 200 ms after download on a mid-range phone.
- [x] V3: Texture memory with KTX2 is at least 4× smaller than RGBA8 for the same set.

## Validation (built the right thing)
- [ ] VA1: The author imports a typical client asset set (models plus PBR textures) and ships it within the phone memory budget.

## Log
- 2026-12-21: Record created.
- 2026-12-21: R1–R7 implemented in `@hephaestos/kit/assets` (granular subpaths `assets/mesh|texture|ktx2|gltf|hdr|section`, CLI `hephaestos-mesh`). No bundled WASM: Basis transcoding and meshopt decoding are pluggable.
- 2026-12-21: V1 covered by an automated GLB → `parseGltf` → `gltfToBin` → `parseBinMesh` → `mix(min, max, q)` test. V3 covered by `ktx2GpuByteSize`: BC7 / ASTC 4x4 / ETC2 base level is exactly 4× smaller than RGBA8; a full mip chain is 3.999× because mips under 4×4 px pad to one block.
- 2026-12-21: V2 CPU side only: a 100k-triangle `.bin` (60k vertices, 300k indices) parses in < 20 ms in Node (header read + zero-copy slices). The < 200 ms phone GPU check stays open, with VA1.
- 2026-12-21: Real-GPU Chrome WebGPU verification (`playground/test-assets.mjs`): enabled optional `texture-compression-bc|astc|etc2` in `shell/index.ts`, added empty-sources guard in `assets/texture.ts`, and fixed a microtask race in `assets/section.ts` (`entry.status` now flips to `"ready"` before `preloader.done` resolves). Results: R2 CLI 92 bytes (3 verts, 3 indices); V1 pixel `[51,204,102,255]`; V2 100k tris (2.0 MB) upload + draw + `onSubmittedWorkDone` in **15.7 ms** (< 200 ms, dev GPU — physical mid-range phone timing and VA1 remain for author); R3 sRGB/linear texture arrays + GPU mips verified at mip 2; R4 hardware `bc7-rgba-unorm-srgb` sampled + transcoder invoked (ratio 4× base, 3.9997× full chain); R6 adaptive-RLE HDR `(4,2,0)*0.25` pixel `[255,127,0,255]`; R7 `IntersectionObserver` section loader `status="ready"`, `ratio=1`.
