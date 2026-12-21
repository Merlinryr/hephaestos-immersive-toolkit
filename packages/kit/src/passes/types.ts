export interface Pass<Src = GPUTextureView, Dst = GPUTextureView, Params = void> {
  resize(width: number, height: number): void;
  encode(encoder: GPUCommandEncoder, src: Src, dst: Dst, params?: Params): void;
  destroy(): void;
}
