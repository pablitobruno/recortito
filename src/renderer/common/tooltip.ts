import type { Attachment } from 'svelte/attachments'
import { acceleratorText } from './format'
import { platform } from './look'

export interface Tip { text: string; /** Atajo de Electron («Control+S») o una tecla suelta («R»). */ shortcut?: string; /** El texto agrega algo al nombre del control: también se lee como descripción. */ describe?: boolean }

const DELAY = 500, WARM = 300
let box: HTMLDivElement | null = null
let owner: Element | null = null
let waiting: Element | null = null
let timer = 0
let hiddenAt = 0

function show(target: HTMLElement, tip: Tip): void {
  if (!target.isConnected) return
  box ??= Object.assign(document.createElement('div'), { className: 'ui-tooltip', popover: 'manual' })
  // El nombre accesible ya está en el control: el globo es solo visual.
  box.setAttribute('aria-hidden', 'true')
  box.textContent = tip.text
  if (tip.shortcut) {
    const key = document.createElement('span')
    key.className = 'key'
    key.textContent = acceleratorText(tip.shortcut, platform())
    box.append(key)
  }
  // Sobre una barra flotante el globo tiene que salir de la barra, no pisarla.
  box.style.setProperty('--popup-gap', target.closest('[popover]') ? '6px' : getComputedStyle(target).getPropertyValue('--popup-gap') || '6px')
  if (!box.isConnected) document.body.append(box)
  if (box.matches(':popover-open')) box.hidePopover()
  box.showPopover({ source: target })
  owner = target
  waiting = null
}

export function hideTooltip(): void {
  clearTimeout(timer)
  waiting = null
  if (box?.matches(':popover-open')) { box.hidePopover(); hiddenAt = Date.now() }
  owner = null
}

/** Globo de ayuda: con el puntero tras una pausa, con el teclado al recibir el foco. Uso: `{@attach tooltip({ text })}` */
export const tooltip = (tip: Tip | null | undefined): Attachment<HTMLElement> => el => {
  if (!tip) return
  if (tip.describe) el.setAttribute('aria-description', tip.text)
  const plan = (): void => {
    clearTimeout(timer)
    waiting = el
    // Al recorrer una barra, el segundo globo sale enseguida.
    timer = window.setTimeout(() => show(el, tip), Date.now() - hiddenAt < WARM ? 0 : DELAY)
  }
  const enter = (e: PointerEvent): void => { if (e.pointerType !== 'touch' && !e.buttons) plan() }
  const focus = (): void => { if (el.matches(':focus-visible')) plan() }
  const key = (e: KeyboardEvent): void => { if (e.key === 'Escape') hideTooltip() }
  el.addEventListener('pointerenter', enter)
  el.addEventListener('focus', focus)
  el.addEventListener('keydown', key)
  for (const type of ['pointerleave', 'pointerdown', 'blur', 'click'] as const) el.addEventListener(type, hideTooltip)
  return () => {
    if (tip.describe) el.removeAttribute('aria-description')
    el.removeEventListener('pointerenter', enter)
    el.removeEventListener('focus', focus)
    el.removeEventListener('keydown', key)
    for (const type of ['pointerleave', 'pointerdown', 'blur', 'click'] as const) el.removeEventListener(type, hideTooltip)
    if (owner === el || waiting === el) hideTooltip()
  }
}
