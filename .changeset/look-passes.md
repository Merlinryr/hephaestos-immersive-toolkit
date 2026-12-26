---
"hephaestos-core": minor
"create-hephaestos": minor
---

- New passes: `passes/ao` (ambient occlusion) and `passes/dof` (depth of field).
- New `wgsl/wind`: one wind and cloud field for the whole scene.
- New optional `stylized` modules: `light` (with colour ramps), `surface`, `outline` and `brush`.
- `createFog` accepts multisampled depth. `createGrade` has `shadowTint` and `highlightTint`. `shadowPcss` skips the filter in full shade.
