import type { Pt, Rect } from '../../shared/doc'

const DIM = 'rgb(0 0 0 / .4)'

export interface Shade {
  /** Zona elegida, que se ve sin oscurecer. */
  hole: Rect | null
  shape: Path2D | null
  /** Ventana que se capturaría con un clic en modo rectángulo. */
  hint: Rect | null
  cross: Pt | null
  /** Oscurece más: la imagen que importa está en un panel aparte. */
  deep: boolean
}

/** Línea clara con un borde oscuro por fuera: se distingue sobre cualquier fondo. */
function frame(ctx: CanvasRenderingContext2D, r: Rect, lw: number, light: string): void {
  ctx.lineWidth = lw
  ctx.strokeStyle = 'rgb(0 0 0 / .35)'
  ctx.strokeRect(r.x - lw * 1.5, r.y - lw * 1.5, r.w + lw * 3, r.h + lw * 3)
  ctx.strokeStyle = light
  ctx.strokeRect(r.x - lw / 2, r.y - lw / 2, r.w + lw, r.h + lw)
}

export function paintShade(ctx: CanvasRenderingContext2D, s: Shade): void {
  const { width: w, height: h } = ctx.canvas, lw = Math.max(1, Math.round(devicePixelRatio))
  ctx.clearRect(0, 0, w, h)
  ctx.fillStyle = s.deep ? 'rgb(0 0 0 / .65)' : DIM
  ctx.fillRect(0, 0, w, h)
  if (s.hole) {
    ctx.clearRect(s.hole.x, s.hole.y, s.hole.w, s.hole.h)
    frame(ctx, s.hole, lw, '#fff')
  }
  if (s.shape) {
    ctx.globalCompositeOperation = 'destination-out'
    ctx.fillStyle = '#000'
    ctx.fill(s.shape)
    ctx.globalCompositeOperation = 'source-over'
    ctx.lineJoin = ctx.lineCap = 'round'
    for (const [color, width] of [['rgb(0 0 0 / .35)', 3], ['#fff', 1]] as const) {
      ctx.strokeStyle = color
      ctx.lineWidth = width * lw
      ctx.stroke(s.shape)
    }
  }
  if (s.hint) frame(ctx, s.hint, lw, 'rgb(255 255 255 / .6)')
  if (s.cross) {
    const { x, y } = s.cross
    ctx.fillStyle = 'rgb(0 0 0 / .4)'
    ctx.fillRect(x + 1, 0, 1, h)
    ctx.fillRect(0, y + 1, w, 1)
    ctx.fillStyle = 'rgb(255 255 255 / .9)'
    ctx.fillRect(x, 0, 1, h)
    ctx.fillRect(0, y, w, 1)
  }
}
