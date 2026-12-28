declare module 'gifenc' {
  type Rgb = number[]
  interface Encoder {
    writeFrame(index: Uint8Array, width: number, height: number, opts: { palette: Rgb[] }): void
    finish(): void
    bytes(): Uint8Array
  }
  export function GIFEncoder(): Encoder
  export function quantize(rgba: Uint8Array | Uint8ClampedArray, colors: number): Rgb[]
  export function applyPalette(rgba: Uint8Array | Uint8ClampedArray, palette: Rgb[]): Uint8Array
}
