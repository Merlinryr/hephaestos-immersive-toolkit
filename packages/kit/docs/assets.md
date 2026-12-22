# assets

`@hephaestos/kit/assets` loads meshes and textures. Import one loader by its own path to keep the bundle small.

Convert a glTF file one time, then load the result:

```sh
npx hephaestos-mesh model.glb public/model.bin
```

```ts
import { BIN_VERTEX_LAYOUT, unpackBinPosition, uploadBinMesh } from "@hephaestos/kit/assets/mesh";
import type { SceneContext } from "@hephaestos/kit/shell";

export async function load({ device, own }: SceneContext) {
  const bin = await fetch("/model.bin").then((r) => r.arrayBuffer());
  const mesh = uploadBinMesh(device, bin, "model");
  own(() => { mesh.vertexBuffer.destroy(); mesh.indexBuffer.destroy(); });
  return { ...mesh, layout: BIN_VERTEX_LAYOUT, wgsl: unpackBinPosition };
}
```

Draw with `setVertexBuffer(0, vertexBuffer)`, `setIndexBuffer(indexBuffer, "uint32")` and `drawIndexed(indexCount)`. In WGSL, call `unpackBinPosition(position, min, max)` with the `min` and `max` of the mesh.

| Path | Use |
|---|---|
| `assets/mesh` | `.bin` meshes, 16 bytes per vertex. UVs clamp to 0-1 |
| `assets/gltf` | `loadGltf`, `parseGltf` for `.glb` and `.gltf`. Give a `meshoptDecoder` for compressed files |
| `assets/texture` | `loadTextureArray` for images of one size, with mip levels |
| `assets/ktx2` | `loadKtx2Texture`. Basis files need a `transcoder` |
| `assets/hdr` | `uploadHdrTexture` for `.hdr` files |
| `assets/section` | `createSectionLoader`: loads a page section when it comes near |

```ts
import { createSectionLoader } from "@hephaestos/kit/assets/section";
import { createPreloader, fetchWithProgress } from "@hephaestos/kit/preload";

const sections = createSectionLoader(createPreloader(), {
  gallery: { load: (report) => fetchWithProgress("/gallery.bin", report) },
});
sections.observe(document.querySelector("#gallery")!, "gallery", { rootMargin: "100%" });
```
