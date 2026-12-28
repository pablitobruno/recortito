import type { Obj, Tool } from '../../../shared/doc'
import type { IconRole } from '../../common'
import { toolInfo, tools, type ToolInfo } from '../../editor/tools'
import type { Style } from '../../editor/style'

export const iconOf = (t: Tool): IconRole => toolInfo(t).icon as IconRole

/** Separadores de la barra: elegir y recortar, trazos, y objetos con contenido. */
const GROUPS: readonly (readonly Tool[])[] = [['select', 'crop'], ['arrow', 'line', 'rect', 'ellipse', 'pen', 'highlight'], ['text', 'callout', 'step', 'stamp', 'redact']]
/** Orden en que las herramientas pasan al menú cuando la ventana se angosta. */
const FIRST_OUT: readonly Tool[] = ['stamp', 'line', 'ellipse', 'callout', 'step', 'pen', 'highlight', 'crop', 'rect', 'text', 'arrow', 'redact', 'select']

export function splitTools(room: number): { groups: ToolInfo[][]; rest: ToolInfo[] } {
  const out = new Set(FIRST_OUT.slice(0, Math.max(0, tools.length - Math.max(1, room))))
  return {
    groups: GROUPS.map(g => g.filter(t => !out.has(t)).map(toolInfo)).filter(g => g.length > 0),
    rest: tools.filter(t => out.has(t.id))
  }
}

type Option = keyof Style
/** Controles que sirven para la herramienta, o los que comparten todos los objetos elegidos. */
export function optionsFor(tool: Tool, selection: readonly Obj[], style: Style): ReadonlySet<Option> {
  const kinds = selection.length ? [...new Set(selection.map(o => o.t))] : [tool]
  const shared = kinds.map(k => toolInfo(k).options).reduce((a, b) => a.filter(o => b.includes(o)))
  const set = new Set<Option>(shared)
  // Lo pixelado y lo desenfocado no tienen color; lo sólido no tiene intensidad.
  if (set.has('redact')) set.delete(style.redact === 'solid' ? 'strength' : 'color')
  return set
}
