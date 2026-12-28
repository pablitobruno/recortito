import type { Pt } from '../../shared/doc'
import type { Action } from '../../shared/types'
import { isTyping, liteTools } from '../editor/tools'
import { colorFormats } from './color'
import { call } from '../common'
import type { PickMode } from './link'
import { lite } from './lite.svelte'

/** Letras de la barra de captura; los menús las muestran al lado de cada opción. */
export const modeKeys = { region: 'R', freehand: 'L', window: 'V', monitor: 'M', fullscreen: 'P', last: 'U', text: 'T', color: 'C', pointer: 'I' } as const
/** Con Ctrl (o Comando) mientras se edita. */
export const actionKeys: Partial<Record<string, Action>> = { s: 'save', u: 'upload', p: 'pin', e: 'edit' }

const ARROWS: Partial<Record<string, Pt>> = {
  ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 }
}
const command = (e: KeyboardEvent): boolean => (e.ctrlKey || e.metaKey) && !e.altKey
const step = (e: KeyboardEvent, d: Pt): Pt => e.shiftKey ? { x: d.x * 10, y: d.y * 10 } : d

/** Devuelve true si la tecla se usó. `free`: el foco no está en ningún control. */
function whileEditing(e: KeyboardEvent, free: boolean): boolean {
  const { stage, shot } = lite, key = e.key.toLowerCase()
  if (command(e) && !e.shiftKey) {
    // Copia la captura aunque haya un objeto elegido: recién dibujado queda elegido, y lo que se espera es la imagen
    if (key === 'c') { lite.copy(); return true }
    const action = actionKeys[key]
    if (action) { void lite.finish([action]); return true }
  }
  if (free && e.key === 'Enter' && !e.shiftKey && !e.ctrlKey) { lite.copy(); return true }
  const d = ARROWS[e.key]
  if (d && free && shot?.adjustable && !lite.drawn) {
    const { x, y } = step(e, d), c = lite.crop, { width, height } = shot.base
    lite.setCrop(command(e)
      ? { ...c, w: Math.max(1, Math.min(width - c.x, c.w + x)), h: Math.max(1, Math.min(height - c.y, c.h + y)) }
      : { ...c, x: Math.max(0, Math.min(width - c.w, c.x + x)), y: Math.max(0, Math.min(height - c.h, c.y + y)) })
    return true
  }
  // En el panel suelto el editor acepta todas las herramientas, pero acá solo existen las de la barra
  const plain = key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey
  if (plain && key !== 'v' && !liteTools.some(t => t.key === key)) return false
  return stage?.handleKey(e) ?? false
}

function whileChoosing(e: KeyboardEvent, free: boolean): boolean {
  const { choice: { mode, purpose }, begin } = lite
  if (e.key === ' ' && lite.drag) { lite.slide(true); return true }
  const d = ARROWS[e.key]
  if (d && (free || lite.drag)) {
    if (mode === 'window' && purpose !== 'color') lite.cycle(d.x + d.y > 0 ? 1 : -1)
    else lite.nudge(step(e, d))
    return true
  }
  if (e.key === 'Enter' && free) { lite.confirm(); return true }
  if (lite.drag || e.altKey) return false
  if (command(e)) {
    if (e.key.toLowerCase() !== 'e' || begin?.intent !== 'lite') return false
    lite.openFull()
    return true
  }
  if (purpose === 'color') {
    const f = colorFormats[Number(e.key) - 1]
    if (f) { lite.choose({ format: f.value }); return true }
  }
  if (begin?.intent !== 'lite') return false
  const key = e.key.toUpperCase()
  const name = (Object.keys(modeKeys) as (keyof typeof modeKeys)[]).find(k => modeKeys[k] === key)
  switch (name) {
    case undefined: return false
    case 'last': if (lite.hasLast) lite.last(); break
    case 'fullscreen': if (begin.monitors > 1) void lite.takeAll(); break
    case 'pointer': if (begin.cursor) lite.setPointer(!lite.choice.pointer); break
    case 'text': case 'color': lite.choose({ purpose: purpose === name ? 'capture' : name }); break
    default: lite.setMode(name satisfies PickMode)
  }
  return true
}

export function onKeyDown(e: KeyboardEvent): void {
  if (!lite.begin || e.defaultPrevented || e.isComposing) return
  const t = e.target instanceof Element ? e.target : document.body
  if (e.key === 'Escape') {
    if (!lite.reading && lite.stage?.handleKey(e)) return
    e.preventDefault()
    lite.back()
    return
  }
  if (isTyping(t) || t instanceof HTMLSelectElement && !command(e) || lite.reading || lite.busy) return
  const free = t === document.body || t === document.documentElement || t instanceof HTMLCanvasElement
  if (lite.editing ? whileEditing(e, free) : whileChoosing(e, free)) e.preventDefault()
}

export function onKeyUp(e: KeyboardEvent): void { if (e.key === ' ') lite.slide(false) }

/** El campo de texto del editor no deja pasar teclas: guardar, subir, fijar y abrir valen igual mientras se escribe. */
export function onKeyCapture(e: KeyboardEvent): void {
  // Main cierra la captura con tres Esc seguidos por si la página no responde: hay que contarle los que sirvieron
  // Mientras se entrega la captura no sirve ninguno: ahí los tres son la única salida
  if (e.key === 'Escape') setTimeout(() => { if (e.defaultPrevented && !lite.busy) call('overlay:alive').catch(console.error) })
  const action = command(e) && !e.shiftKey ? actionKeys[e.key.toLowerCase()] : undefined
  if (!action || !lite.stage?.isEditingText || !isTyping(e.target) || lite.busy) return
  e.preventDefault()
  e.stopPropagation()
  void lite.finish([action])
}
