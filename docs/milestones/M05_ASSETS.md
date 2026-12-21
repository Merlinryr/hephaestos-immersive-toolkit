# M05: Assets

**State:** Planned
**Goal:** Meshes and textures load fast and small, from a compact own format and from glTF.

## Relations
- Depends on: [M04](M04_PRODUCTION_LAYER.md)
- Enables: [M06](M06_PASSES_AND_SIM.md)

## Requirements
- [ ] R1: `.bin` mesh format: 32-byte header (counts, bounds), 16-byte vertex (`unorm16x4` position, `snorm8x4` normal, `unorm16x2` UV), `u32` indices; uploaded without CPU decode (D12).
- [ ] R2: Converter CLI: glTF/GLB to `.bin`.
- [ ] R3: Texture arrays: one layer per asset, `createImageBitmap` + `copyExternalImageToTexture`, sRGB for colour, linear for data, mips generated on the GPU.
- [ ] R4: KTX2/Basis textures with transcoding.
- [ ] R5: Minimal glTF/GLB reader: meshes, quantized attributes, `EXT_meshopt_compression`, node TRS by name.
- [ ] R6: RGBE `.hdr` loader to `rgba16float`.
- [ ] R7: Lazy loading per section, with load progress reported through the preloader API.

## Verification (built right)
- [ ] V1: Round-trip test: glTF → `.bin` → GPU gives the same vertex positions within quantization error.
- [ ] V2: A 100k-triangle mesh loads and shows in under 200 ms after download on a mid-range phone.
- [ ] V3: Texture memory with KTX2 is at least 4× smaller than RGBA8 for the same set.

## Validation (built the right thing)
- [ ] VA1: The author imports a typical client asset set (models plus PBR textures) and ships it within the phone memory budget.

## Log
- 2026-12-21: Record created.
