import type { CursorPatch, Pixels } from '../../shared/types'
import { cropPixels } from '../editor/scene'
import { paste } from './pixels'

const image = (px: Pixels): ImageData =>
  new ImageData(new Uint8ClampedArray(px.data.buffer as ArrayBuffer, px.data.byteOffset, px.data.byteLength), px.width, px.height)

/** Pantalla congelada: un canvas de un píxel por píxel físico y su copia en memoria, que es la que se recorta y se lee. */
export class Frozen {
  px: Pixels | null = null
  private patch: CursorPatch | null = null
  private under: Pixels | null = null
  private readonly ctx: CanvasRenderingContext2D

  constructor(readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d', { alpha: false })!
    canvas.addEventListener('contextrestored', () => this.paint())
  }

  show(frame: Pixels, patch: CursorPatch | null, withPointer: boolean): void {
    this.px = frame
    this.patch = patch
    this.under = patch && cropPixels(frame, { x: patch.x, y: patch.y, w: patch.width, h: patch.height })
    if (withPointer && patch) paste(frame, patch, patch.x, patch.y)
    const { canvas } = this
    if (canvas.width !== frame.width || canvas.height !== frame.height) {
      canvas.width = frame.width
      canvas.height = frame.height
    }
    canvas.style.width = `${frame.width / devicePixelRatio}px`
    canvas.style.height = `${frame.height / devicePixelRatio}px`
    this.paint()
  }

  /** Pega o saca el puntero en la imagen y en la pantalla, sin repintar el resto. */
  setPointer(on: boolean): void {
    const { px, patch, under } = this
    if (!px || !patch || !under) return
    const from = on ? patch : under
    paste(px, from, patch.x, patch.y)
    this.ctx.putImageData(image(from), patch.x, patch.y)
  }

  /** Suelta la imagen: entre capturas no queda nada de la pantalla en memoria. */
  clear(): void {
    this.px = this.patch = this.under = null
    this.canvas.width = this.canvas.height = 1
  }

  private paint(): void { if (this.px) this.ctx.putImageData(image(this.px), 0, 0) }
}
