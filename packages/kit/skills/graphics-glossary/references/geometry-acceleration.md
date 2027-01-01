# Geometry, Acceleration Structures, Culling & LOD

## SDF (Signed Distance Field / Function)
- **Definition:** Scalar field `f(p)` returning the shortest distance from point `p` to a surface: positive outside, `0` on the surface, negative inside.
- **Mechanics / Math:** Exact SDFs satisfy `|∇f(p)| = 1` (Lipschitz constant 1). **Sphere tracing** marches `p += rd * f(p)` until `f(p) < eps` or `t > maxT`. CSG: union `min(a,b)`, intersection `max(a,b)`, subtract `max(a,-b)`, polynomial/exp smooth union `smin(a,b,k)`. Non-exact ops (twist, domain warp, `smin`) break Lipschitz=1 and require step scaling (`* 0.5` or smaller). Domain repetition folds `p = p - s * round(p / s)`. Surface normal via 4-tap tetrahedral finite difference (`e = vec2f(1,-1) * eps`). 2D/3D SDF textures can be built via **JFA (Jump Flooding Algorithm)** or tetrahedra scan conversion.
- **Cost & Trade-offs:** Zero triangles and infinite crispness, ideal for organic CSG, soft shadows (`min(k * h / t)`), and 4-tap SDF AO. Per-pixel cost scales with scene complexity and march steps; poor for arbitrary high-poly rigged meshes.
- **WebGPU / Hephaestos hook:** Used in `template/shaders/scene.wgsl`, `studio`, `scroll`, and `opsis` (octant-folded crystal SDF). Pairs with `shader-craft/references/sdf-light-gi.md`.

## BVH (Bounding Volume Hierarchy)
- **Definition:** Tree of nested bounding volumes (usually **AABB**s — Axis-Aligned Bounding Boxes, sometimes OBBs) partitioning scene geometry for `O(log N)` ray, frustum, or collision queries.
- **Mechanics / Math:** **SAH (Surface Area Heuristic)** chooses splits minimizing `C = C_trav + (SA_L/SA_P)*N_L + (SA_R/SA_P)*N_R`. **LBVH** builds in parallel on GPU by computing 30-bit **Morton (Z-order) codes** of primitive centroids, radix-sorting them, and linking internal nodes bottom-up. Two-level setups separate **BLAS** (bottom-level mesh/object local space) from **TLAS** (top-level transformed instances). Traversal uses slab ray-AABB intersection; in WGSL use either a small explicit `array<u32, 32>` stack or **stackless skip-pointers** (threaded rope/hit-miss links) to reduce register pressure.
- **Cost & Trade-offs:** Excellent for sparse, heterogeneous triangle meshes and exact ray-tracing/picking; LBVH builds fast per frame for dynamic scenes, SAH gives faster trace times for static scenes. Inferior to SDFs for smooth procedural CSG and to uniform grids for equal-sized particles.
- **WebGPU / Hephaestos hook:** Core WebGPU lacks built-in hardware RT/BVH pipelines; build compute-shader LBVH/BVH in `storage` buffers when software ray-tracing or broad-phase picking outgrows brute force or SDFs. Not needed in current procedural playground scenes.

## Spatial Hashing & Uniform Grids
- **Definition:** Partitioning space into equal-sized cells of size `h` (often matching particle interaction radius) mapped into a dense array or fixed hash table.
- **Mechanics / Math:** Cell key `floor(p / h)` hashes via integer primes/PCG to a bucket (for unbounded worlds) or flattens `x + y*W + z*W*H` (bounded grids). GPU build pipeline: compute cell ID per item → **radix sort** (or atomic count + **Blelloch scan** + scatter) → store `(cellStart, cellEnd)`. Queries inspect only `3^d` neighboring cells (9 in 2D, 27 in 3D).
- **Cost & Trade-offs:** `O(N)` build/query when item density is uniform; zero tree traversal divergence. Wastes memory or degrades badly when primitive sizes vary wildly (where BVH wins).
- **WebGPU / Hephaestos hook:** Use in compute shaders for SPH fluids, boids, particle collisions, and neighbor searches (`gpu-gems/references/simulation.md` `[GG3-32]`).

## Octree / Quadtree / SVO (Sparse Voxel Octree) & 3D DDA
- **Definition:** Hierarchical spatial subdivision splitting 2D nodes into 4 (**quadtree**) or 3D nodes into 8 (**octree**). **SVO** allocates children only where surface/volume data exists; often stores 4³–8³ **brick maps** at leaves.
- **Mechanics / Math:** **3D DDA (Digital Differential Analyzer)** steps cleanly from voxel cell to adjacent cell along a ray without missing thin walls: track `tMax` (distance to next axis plane) and `tDelta = abs(1 / rd)` per axis; advance the smallest `tMax` axis (`mask = tMax <= min(tMax.yzx, tMax.zxy)`).
- **Cost & Trade-offs:** SVOs compress sparse huge worlds compared to dense 3D textures; 2D-tiled atlases work when 3D textures hit limits. Pointer chasing hurts coherence on GPU unless packed in flat arrays/bricks.
- **WebGPU / Hephaestos hook:** Maps to `texture_3d` or `storage` brick pools + compute traversal (`gpu-gems/references/image-post.md` `[GG2-37]`, `shader-craft/references/perf-math.md`).

## Culling
- **Definition:** Skipping geometry, lights, or instances that cannot affect the final image before expensive shading or rasterization.
- **Mechanics / Math:**
  - **Frustum culling:** Extract 6 clip planes from `viewProj` (**Gribb-Hartmann** method, normalizing rows); reject AABB if all 8 corners lie outside any plane (or use the positive-vertex "p-vertex" test per plane).
  - **Backface & normal-cone culling:** Per-triangle winding (`cross` sign) in hardware, or per-cluster/meshlet normal cone check `dot(coneAxis, viewDir) >= sin(coneAngle)` to reject whole patches facing away.
  - **Occlusion culling & Hi-Z (HZB — Hierarchical-Z):** Build a conservative depth pyramid mip chain (take `max` for standard `[0,1]` depth or `min` for **reverse-Z** `[1,0]` over each 2×2 block, handling odd dimensions with 3×3 taps). Project an object's AABB to screen rect, pick the mip where the rect covers ≤2×2 texels, and reject if the nearest AABB corner is strictly behind the mip's farthest depth. **Two-phase occlusion culling** tests current frame against *previous frame* Hi-Z, draws visible objects, rebuilds Hi-Z, then re-tests rejected objects to eliminate 1-frame pop-in without CPU readback.
  - **Subpixel / small-primitive & distance culling:** Reject instances whose projected sphere/AABB spans `< 1 px` or exceeds `maxDist`.
- **Cost & Trade-offs:** Always keep culling on the GPU when instance counts are large; never read occlusion queries back in the same frame (stalls the pipeline). Shadow casters require culling against the *light* frustum, not the camera frustum.
- **WebGPU / Hephaestos hook:** Pair compute cull passes with `drawIndirect` / `drawIndexedIndirect`; `particle-field/field.wgsl` already performs backface/limb and frustum culling in compute.

## GPU-Driven Rendering & Indirect Draws
- **Definition:** Letting a GPU compute shader cull, choose LOD, compact survivors, and write draw arguments directly into a buffer consumed by `pass.drawIndirect(buf, offset)` or `drawIndexedIndirect`.
- **Mechanics / Math:** Compute writes `{ indexCount, instanceCount, firstIndex, baseVertex, firstInstance }` (20 bytes for indexed) or `{ vertexCount, instanceCount, firstVertex, firstInstance }` (16 bytes non-indexed). Compact visible instance IDs via `atomicAdd(&drawArgs.instanceCount, 1u)` (unordered, fastest) or **Blelloch scan** (deterministic order).
- **Cost & Trade-offs:** Cuts CPU draw-call overhead to ~1 call per pipeline/material, enabling tens of thousands of distinct meshes/LODs. Requires `GPUBufferUsage.INDIRECT | STORAGE` and careful barrier/reset passes (`writeBuffer` or compute reset of `instanceCount = 0`).
- **WebGPU / Hephaestos hook:** Supported natively in WebGPU (`renderPass.drawIndirect` / `drawIndexedIndirect`).

## LOD (Level of Detail) & Continuous Terrain
- **Definition:** Reducing geometric or shading complexity based on screen-space coverage/distance.
- **Mechanics / Math:** Discrete mesh LOD swaps indexed buffers using hysteresis bands or dithered alpha/noise crossfades to hide pops. **Geometry clipmaps** nest camera-centered toroidal grids doubling spacing per ring. **CDLOD** morphs vertices smoothly toward parent height inside each quadtree band. **Meshlets / Cluster LOD** split meshes into ~64–128 triangle micro-clusters with error bounds for seamless streaming/culling.
- **Cost & Trade-offs:** Massive vertex/overdraw savings; watch seams/T-junctions at level boundaries and keep textures mipmapped.
- **WebGPU / Hephaestos hook:** `veil` uses 2-LOD procedural grass (12-vert near / 6-vert far strips) and 2-LOD `BinMesh` wildflowers (`playground/experiments/veil/`).

## Billboards & Impostors
- **Definition:** Replacing distant 3D objects with camera-aligned quads or baked view-dependent sprites to slash triangle count while preserving silhouette and lighting.
- **Mechanics / Math:**
  - **Billboards:** Cylindrical (lock up axis, turn around Y — trees, grass), spherical (face camera — particles/pollen), or crossed star quads (3 intersecting planes — clumps).
  - **Multi-plate parallax impostors:** Bake object at startup into 2–4 depth-separated premultiplied-alpha layers (e.g. back foliage, wood, front canopy) and shift plates slightly per camera/wind offset.
  - **Octahedral impostors (Ryan Brucks):** Map sphere directions `d` onto a 2D square `[-1,1]²` (**octahedral encoding**: `p = d.xy / (|d.x|+|d.y|+|d.z|)`, folding `z < 0` corners outward; **hemisphere mode** maps `y >= 0` for grounded props to double texel density). Bake an `N×N` grid atlas of orthographic views storing **albedo + alpha**, **world/view normal**, and **depth** per tile. At runtime, project the camera vector into `octUV`, locate the enclosing cell triangle (3 views, barycentric weights) or quad (4 views), reconstruct parallax-shifted UVs using the baked depth map so silhouettes and shadows align during blending, and relight dynamically from the blended normal map.
  - **True impostors:** Render a bounding box and raycast depth/relief maps packed per face.
- **Cost & Trade-offs:** Octahedral impostors reduce 50k-triangle trees to 2 triangles with continuous 360°/hemisphere angles and real dynamic lighting; cost is atlas VRAM (e.g. 2K–4K RGBA + normal/depth) and 3–4 texture taps per fragment, plus slight swimming under extreme close-ups. Multi-plate impostors give rich wind parallax for small camera swings but fail at wide angles.
- **WebGPU / Hephaestos hook:** `veil/landscape.ts` bakes 3× 4×MSAA premultiplied multi-plate oak impostors at startup. Use octahedral impostors when instancing hundreds of complex 3D assets viewed from arbitrary angles (`gpu-gems/references/image-post.md` `[GG3-21]`).

## Alpha-to-Coverage (A2C)
- **Definition:** Converts fragment alpha into an MSAA sample coverage mask, giving order-independent soft foliage/cutout edges without depth sorting.
- **Mechanics / Math:** Enable `multisample: { count: 4, alphaToCoverageEnabled: true }` on the pipeline. Pair with mip-preserved alpha (scale mip alpha so coverage stays constant across distances).
- **Cost & Trade-offs:** Eliminates alpha-blend sort artifacts and sharp cutout aliasing; produces slight stippling at very low alpha and requires MSAA.
- **WebGPU / Hephaestos hook:** Native WebGPU pipeline flag (`alphaToCoverageEnabled`).

## Vertex-Bufferless Geometry & `BinMesh`
- **Definition:** Two lightweight geometry strategies that eliminate bloat.
- **Mechanics / Math:** **Vertex-bufferless** draws synthesize vertices directly inside `@vertex` from `@builtin(vertex_index)`, `@builtin(instance_index)`, and integer hashes/storage buffers (`pass.draw(verts, instances)`). **`BinMesh`** packs static CPU/glTF meshes into 16 bytes/vertex (quantized `u16` positions decoded in WGSL via `unpackBinPosition(pos, min, max)`, packed normals/UVs, 32-byte header).
- **Cost & Trade-offs:** Zero upload/layout overhead for procedural blades, quads, lathes, and sprites; `BinMesh` cuts bandwidth ~2–3× vs float32 attributes for arbitrary meshes.
- **WebGPU / Hephaestos hook:** `hephaestos-core/assets/mesh` (`encodeBinMesh`, `uploadBinMesh`, `BIN_VERTEX_LAYOUT`, `unpackBinPosition`) and `hephaestos-mesh` CLI.
