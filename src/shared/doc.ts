// Documento editable de una captura. Lo comparten Lite, Completa y el historial.
// Las coordenadas están siempre en píxeles de la imagen base, sin rotar.
// Con `turns`, lo que se lee (texto, globos, pasos, sellos) se dibuja derecho en el resultado: x, y, w, h son la caja que ocupa en la base.
// Para girar un documento hay que usar rotateDoc, de editor/geometry, que rehace esas cajas.
export type Pt = { x: number; y: number }
export type Rect = { x: number; y: number; w: number; h: number }

/** `width` es el grosor del trazo. Texto, globo, paso, sello y ocultar no lo usan. */
type Base = { id: string; color: string; width: number }
export type RedactMode = 'solid' | 'pixelate' | 'blur'
export type StampKind = 'check' | 'cross' | 'warning' | 'question' | 'star' | 'cursor'

export type Obj =
  | (Base & { t: 'rect' | 'ellipse'; x: number; y: number; w: number; h: number; fill?: string })
  | (Base & { t: 'arrow' | 'line'; a: Pt; b: Pt })
  | (Base & { t: 'pen' | 'highlight'; pts: Pt[] })
  | (Base & { t: 'text'; x: number; y: number; w: number; h: number; text: string; size: number; font: string; bold: boolean; background?: string })
  | (Base & { t: 'callout'; x: number; y: number; w: number; h: number; tail: Pt; text: string; size: number; font: string; bold: boolean })
  // El número sale del orden en la lista: al borrar uno, los demás se renumeran.
  | (Base & { t: 'step'; x: number; y: number; r: number })
  | (Base & { t: 'stamp'; kind: StampKind; x: number; y: number; w: number; h: number })
  | (Base & { t: 'redact'; mode: RedactMode; x: number; y: number; w: number; h: number; strength: number })

export type ObjType = Obj['t']
export type Tool = 'select' | 'crop' | ObjType

export interface Doc {
  v: 1
  crop: Rect
  /** Giros de 90° en sentido horario, aplicados al resultado final. */
  turns: 0 | 1 | 2 | 3
  /** Escala del resultado final (1 = tamaño original). */
  scale: number
  objs: readonly Obj[]
}

export const newDoc = (width: number, height: number): Doc =>
  ({ v: 1, crop: { x: 0, y: 0, w: width, h: height }, turns: 0, scale: 1, objs: [] })

/** true si el resultado es idéntico a la imagen base. */
export const isPristine = (d: Doc, width: number, height: number): boolean =>
  d.objs.length === 0 && d.turns === 0 && d.scale === 1 &&
  d.crop.x === 0 && d.crop.y === 0 && d.crop.w === width && d.crop.h === height

export const hasRedaction = (d: Doc): boolean => d.objs.some(o => o.t === 'redact')
