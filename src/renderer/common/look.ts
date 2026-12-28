import type { Look } from '../../shared/types'
import { call, on } from './api'
import { useSymbols } from './symbols'
import './tokens.css'
import './base.css'

type Platform = Look['platform']

/** Se usa si main no responde: legible siempre, sin depender de materiales del sistema. */
const fallback = (): Look => {
  const dark = matchMedia('(prefers-color-scheme: dark)').matches
  return {
    platform: navigator.userAgent.includes('Mac') ? 'darwin' : 'win32',
    theme: dark ? 'dark' : 'light',
    material: 'solid',
    accent: dark ? { fill: '#4cc2ff', text: '#99ebff', on: '#000000' } : { fill: '#0067c0', text: '#003e92', on: '#ffffff' },
    reduceTransparency: true
  }
}

export function setLook(look: Look): void {
  const root = document.documentElement
  root.dataset.platform = look.platform
  root.dataset.theme = look.theme
  root.dataset.material = look.material
  root.toggleAttribute('data-reduce-transparency', look.reduceTransparency)
  root.style.setProperty('--sys-accent-fill', look.accent.fill)
  root.style.setProperty('--sys-accent-text', look.accent.text)
  root.style.setProperty('--sys-on-accent', look.accent.on)
}

/**
 * Aplica el aspecto del sistema y lo mantiene al día. Hay que esperarla antes de montar la interfaz,
 * así el primer cuadro ya sale con el tema correcto. Devuelve la función para dejar de escuchar.
 */
export async function applyLook(): Promise<() => void> {
  // Se escucha antes de preguntar: un cambio que llegue en el medio no se pierde ni se pisa con el valor viejo.
  let fresher = false
  const off = on('look', l => { fresher = true; setLook(l) })
  try {
    const look = await call('app:look')
    if (!fresher) setLook(look)
  } catch (e) {
    console.error('No se pudo leer el aspecto del sistema; se usa uno básico.', e)
    if (!fresher) setLook(fallback())
  }
  if (platform() === 'darwin') try { useSymbols(await call('app:symbols')) } catch (e) { console.error('No se pudieron leer los íconos del sistema; se usan los propios.', e) }
  return off
}

/** Para textos que cambian por sistema (nombres de teclas) y para la estructura de la ventana. Colores, medidas y formas se resuelven con variables CSS. */
export const platform = (): Platform => document.documentElement.dataset.platform === 'darwin' ? 'darwin' : 'win32'

/** Dónde queda la app cuando se cierra la ventana. */
export const trayPlace = (): string => platform() === 'darwin' ? 'el ícono de la barra de menús' : 'el ícono junto al reloj'
