# create-hephaestos

## 1.1.0

### Minor Changes

- - Ship portable agent rules (`rules/hephaestos.md`), four Agent Skills (`hephaestos-workflow`, `gpu-gems`, `shader-craft`, `graphics-glossary`), and the `hephaestos-skills` CLI in `hephaestos-core`.
  - Scaffold all four skills directly from `hephaestos-core` in `create-hephaestos` from a single source of truth.
- 94535f9: - New passes: `passes/ao` (ambient occlusion) and `passes/dof` (depth of field).
  - New `wgsl/wind`: one wind and cloud field for the whole scene.
  - New optional `stylized` modules: `light` (with colour ramps), `surface`, `outline` and `brush`.
  - `createFog` accepts multisampled depth. `createGrade` has `shadowTint` and `highlightTint`. `shadowPcss` skips the filter in full shade.

## 1.0.0

### Major Changes

- First stable release.
