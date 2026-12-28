import type { Rect } from '../../shared/doc'
import { cssText, layout, lineHeight, padding, SLACK, uprightBox, type TextObj } from './text'
import type { Turns } from './geometry'

/** Campo invisible ubicado justo encima del texto: el canvas dibuja las letras y el campo pone cursor, selección e IME. */
export class TextField {
  private readonly el = document.createElement('textarea')
  private closed = false

  constructor(parent: HTMLElement, text: string, label: string, private readonly on: { input: (text: string) => void; done: () => void }) {
    const el = this.el
    el.value = text
    el.setAttribute('aria-label', label)
    el.spellcheck = false
    el.autocapitalize = 'off'
    el.wrap = 'soft'
    Object.assign(el.style, {
      position: 'absolute', left: '0', top: '0', margin: '0', padding: '0', border: '0', outline: 'none', resize: 'none', overflow: 'hidden',
      background: 'transparent', color: 'transparent', boxShadow: 'none', borderRadius: '0', minWidth: '0', minHeight: '0', maxWidth: 'none', maxHeight: 'none',
      transformOrigin: '0 0', cursor: 'text', userSelect: 'text', touchAction: 'auto'
    })
    el.addEventListener('input', () => {
      if (/[\t\r]/.test(el.value)) {
        // El tabulador mide distinto en el canvas.
        const clean = (s: string): string => s.replace(/\r\n?/g, '\n').replace(/\t/g, '  ')
        const at = clean(el.value.slice(0, el.selectionEnd)).length
        el.value = clean(el.value)
        el.setSelectionRange(at, at)
      }
      on.input(el.value)
    })
    el.addEventListener('keydown', e => {
      // Escribir nunca dispara atajos de la ventana.
      e.stopPropagation()
      if (e.isComposing) return
      if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); this.finish() }
    })
    el.addEventListener('keyup', e => e.stopPropagation())
    el.addEventListener('blur', () => this.finish())
    parent.append(el)
  }

  /** `at` es la caja del texto ya girada, en píxeles CSS; `scale` va de píxel de imagen a píxel CSS. */
  place(o: TextObj, turns: Turns, at: Rect, scale: number, caret: string): void {
    const u = uprightBox(o, turns), pad = padding(o), height = layout(o, turns).length * lineHeight(o.size)
    const top = o.t === 'callout' ? (u.h - height) / 2 : pad.y
    // El alto lleva un margen: si las letras del último renglón lo pasaran, el campo se correría por dentro.
    Object.assign(this.el.style, {
      transform: `translate(${at.x + pad.x * scale}px, ${at.y + top * scale}px) scale(${scale})`,
      width: `${u.w - 2 * pad.x + SLACK}px`, height: `${height + o.size}px`,
      textAlign: o.t === 'callout' ? 'center' : 'left', caretColor: caret
    }, cssText(o))
  }

  focus(select: boolean): void {
    this.el.focus({ preventScroll: true })
    if (select) this.el.select()
    else this.el.setSelectionRange(this.el.value.length, this.el.value.length)
  }

  owns(target: EventTarget | null): boolean { return target === this.el }

  finish(): void {
    if (this.closed) return
    this.closed = true
    this.on.done()
    this.el.remove()
  }
}
