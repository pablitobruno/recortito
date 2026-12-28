import type { Tool } from '../../shared/doc'
import type { Style } from './style'

export interface ToolInfo {
  id: Tool
  label: string
  /** Nombre del papel que cumple el ícono; cada plataforma pone su dibujo. */
  icon: string
  /** Letra que la activa, sin modificadores. */
  key: string
  lite: boolean
  /** Controles que tienen sentido con esta herramienta. */
  options: readonly (keyof Style)[]
}

export const tools: readonly ToolInfo[] = [
  { id: 'select', label: 'Seleccionar', icon: 'select', key: 'v', lite: false, options: [] },
  { id: 'crop', label: 'Recortar', icon: 'crop', key: 'c', lite: false, options: [] },
  { id: 'arrow', label: 'Flecha', icon: 'arrow', key: 'f', lite: true, options: ['color', 'width'] },
  { id: 'line', label: 'Línea', icon: 'line', key: 'l', lite: false, options: ['color', 'width'] },
  { id: 'rect', label: 'Rectángulo', icon: 'rect', key: 'r', lite: true, options: ['color', 'width', 'fill'] },
  { id: 'ellipse', label: 'Elipse', icon: 'ellipse', key: 'e', lite: false, options: ['color', 'width', 'fill'] },
  { id: 'pen', label: 'Lápiz', icon: 'pen', key: 'p', lite: false, options: ['color', 'width'] },
  { id: 'highlight', label: 'Resaltador', icon: 'highlight', key: 'h', lite: true, options: ['color', 'width'] },
  { id: 'text', label: 'Texto', icon: 'text', key: 't', lite: true, options: ['color', 'size', 'font', 'bold', 'background'] },
  { id: 'callout', label: 'Globo', icon: 'callout', key: 'g', lite: false, options: ['color', 'size', 'font', 'bold'] },
  { id: 'step', label: 'Paso numerado', icon: 'step', key: 'n', lite: false, options: ['color', 'size'] },
  { id: 'stamp', label: 'Sello', icon: 'stamp', key: 's', lite: false, options: ['stamp', 'color', 'size'] },
  { id: 'redact', label: 'Ocultar', icon: 'redact', key: 'o', lite: true, options: ['redact', 'color', 'strength'] }
]
export const liteTools: readonly ToolInfo[] = tools.filter(t => t.lite)
export const toolInfo = (id: Tool): ToolInfo => tools.find(t => t.id === id)!

export const redactModes = [
  { id: 'solid', label: 'Sólido', hint: 'La opción segura para datos sensibles' },
  { id: 'pixelate', label: 'Pixelado', hint: 'Estético: con texto grande podría deducirse el contenido' },
  { id: 'blur', label: 'Desenfoque', hint: 'Estético: con texto grande podría deducirse el contenido' }
] as const

export const stampKinds = [
  { id: 'check', label: 'Correcto' }, { id: 'cross', label: 'Incorrecto' }, { id: 'warning', label: 'Atención' },
  { id: 'question', label: 'Pregunta' }, { id: 'star', label: 'Estrella' }, { id: 'cursor', label: 'Puntero' }
] as const

const LABELS: Partial<Record<string, string>> = { select: 'Selección', crop: 'Recorte' }
export const objectLabel = (t: Tool): string => LABELS[t] ?? toolInfo(t).label

/** true si la tecla va dirigida a un campo de texto: ahí no corre ningún atajo. */
export const isTyping = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && (target.isContentEditable || target.matches('textarea, input:not([type=button], [type=checkbox], [type=radio], [type=range], [type=color])'))
