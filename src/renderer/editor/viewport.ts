import type { Pt, Rect } from '../../shared/doc'
import { rotPt, rotRect, undoTurns, type Turns } from './geometry'
import { viewAt, type View } from './scene'

const MAX_ZOOM = 32
const MARGIN = 24

/** Relación entre la imagen (girada) y los píxeles físicos del canvas. */
export class Viewport {
  view: View = { scale: 1, ox: 0, oy: 0 }
  width = 0
  height = 0
  /** Píxeles físicos por píxel CSS. */
  dpr = 1
  /** Mientras vale, la vista se reajusta sola al cambiar el tamaño del panel. */
  fitted = true
  constructor(public turns: Turns, public area: Rect, readonly fixed: boolean) {}

  toView(p: Pt): Pt {
    const r = rotPt(p, this.turns), v = this.view
    return { x: r.x * v.scale + v.ox, y: r.y * v.scale + v.oy }
  }
  toImage(p: Pt): Pt {
    const v = this.view
    return rotPt({ x: (p.x - v.ox) / v.scale, y: (p.y - v.oy) / v.scale }, undoTurns(this.turns))
  }
  rect(r: Rect): Rect {
    const u = rotRect(r, this.turns), v = this.view
    return { x: u.x * v.scale + v.ox, y: u.y * v.scale + v.oy, w: u.w * v.scale, h: u.h * v.scale }
  }
  /** Parte de la imagen que entra en el canvas. */
  visible(): Rect {
    const a = this.toImage({ x: 0, y: 0 }), b = this.toImage({ x: this.width, y: this.height })
    return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) }
  }

  private fitScale(): number {
    const u = rotRect(this.area, this.turns), m = 2 * MARGIN * this.dpr
    return Math.min(1, Math.max(16, this.width - m) / u.w, Math.max(16, this.height - m) / u.h)
  }

  fit(): void {
    if (this.fixed) {
      const bleed = (this.width - this.area.w) / 2
      this.view = viewAt(this.area, 0, 1, bleed, bleed)
      return
    }
    this.fitted = true
    this.centre(this.fitScale())
  }

  private centre(scale: number): void {
    const u = rotRect(this.area, this.turns)
    this.view = viewAt(this.area, this.turns, scale, Math.round((this.width - u.w * scale) / 2), Math.round((this.height - u.h * scale) / 2))
  }

  /** `at` queda quieto en pantalla; por defecto, el centro. */
  zoom(scale: number, at: Pt = { x: this.width / 2, y: this.height / 2 }): void {
    if (this.fixed) return
    const old = this.view, s = Math.min(MAX_ZOOM, Math.max(Math.min(0.05, this.fitScale()), scale)), k = s / old.scale
    this.fitted = false
    this.view = { scale: s, ox: Math.round(at.x - (at.x - old.ox) * k), oy: Math.round(at.y - (at.y - old.oy) * k) }
    this.clamp()
  }

  pan(dx: number, dy: number): void {
    if (this.fixed) return
    this.fitted = false
    this.view = { ...this.view, ox: Math.round(this.view.ox + dx), oy: Math.round(this.view.oy + dy) }
    this.clamp()
  }

  resize(width: number, height: number, dpr: number): void {
    const dw = width - this.width, dh = height - this.height, first = this.width === 0
    this.width = width
    this.height = height
    this.dpr = dpr
    if (this.fixed || this.fitted || first) this.fit()
    else this.pan(dw / 2, dh / 2)
  }

  /** Que la imagen no se pueda perder fuera del panel. */
  private clamp(): void {
    const r = this.rect(this.area), keep = 48 * this.dpr
    const limit = (at: number, size: number, room: number): number =>
      Math.round(Math.min(room - Math.min(keep, size), Math.max(Math.min(keep, size) - size, at)) - at)
    this.view = { ...this.view, ox: this.view.ox + limit(r.x, r.w, this.width), oy: this.view.oy + limit(r.y, r.h, this.height) }
  }
}
