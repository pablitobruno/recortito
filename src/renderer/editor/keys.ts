import type { Pt } from '../../shared/doc'
import { tools } from './tools'
import type { Stage } from './stage'

const ARROWS: Partial<Record<string, Pt>> = {
  ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 }
}

const withCtrl = (s: Stage, e: KeyboardEvent): boolean => {
  const k = e.key.toLowerCase()
  if (k === 'z') { if (e.shiftKey) s.redo(); else s.undo(); return true }
  if (k === 'y') { s.redo(); return true }
  if (k === 'a') { s.selectAll(); return true }
  // La tecla no se toma: la ventana copia además la imagen entera, para pegarla en otro programa.
  if (k === 'c') { s.copy(); return false }
  if (k === 'x') return s.cut()
  if (k === 'v') return s.paste()
  if (k === 'd') return s.duplicate()
  if (e.code === 'BracketRight') return s.reorder(e.shiftKey ? 'front' : 'forward')
  if (e.code === 'BracketLeft') return s.reorder(e.shiftKey ? 'back' : 'backward')
  if (s.mode === 'fixed') return false
  if (k === '+' || k === '=') { s.zoomBy(1.25); return true }
  if (k === '-') { s.zoomBy(0.8); return true }
  if (k === '0') { s.zoomToFit(); return true }
  if (k === '1') { s.zoomTo(1); return true }
  return false
}

/** Devuelve true si la tecla se usó. `focused`: el foco está en la imagen o en ningún control. */
export const handleKey = (s: Stage, e: KeyboardEvent, focused: boolean): boolean => {
  const ctrl = e.ctrlKey || e.metaKey
  if (e.key === 'Escape') return s.escape()
  if (e.key === 'Delete' || e.key === 'Backspace') return !ctrl && s.remove()
  if (e.key === 'PageUp') return s.reorder(ctrl ? 'front' : 'forward')
  if (e.key === 'PageDown') return s.reorder(ctrl ? 'back' : 'backward')
  // Flechas, Enter y Tab son del control que tenga el foco: no se le quitan a un botón ni a un deslizador.
  if (focused) {
    const d = ARROWS[e.key]
    if (d && !e.altKey) return s.nudge(d, e.shiftKey ? 10 : 1, ctrl)
    if (e.key === 'Enter' && !ctrl) return s.enter()
    if (e.key === 'Tab' && !ctrl && !e.altKey) return s.cycle(e.shiftKey ? -1 : 1)
  }
  // AltGr llega como Ctrl+Alt y sirve para escribir símbolos.
  if (ctrl) return !e.altKey && withCtrl(s, e)
  if (e.altKey || e.shiftKey || e.key.length !== 1) return false
  const t = tools.find(v => v.key === e.key.toLowerCase())
  return !!t && s.allows(t.id) && (s.setTool(t.id), true)
}
