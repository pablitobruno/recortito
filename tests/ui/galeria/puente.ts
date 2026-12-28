// Puente falso para la galería: responde app:look según la dirección (?theme=dark&platform=darwin&material=vibrancy)
import type { Bridge } from '../../../src/shared/ipc'
import type { Look } from '../../../src/shared/types'

const q = new URLSearchParams(location.search)
const dark = q.get('theme') === 'dark', mac = q.get('platform') === 'darwin'
const accents = {
  win: { fill: '#0067c0', text: '#003e92', on: '#ffffff' }, winDark: { fill: '#4cc2ff', text: '#99ebff', on: '#000000' },
  mac: { fill: '#0064d2', text: '#0064d2', on: '#ffffff' }, macDark: { fill: '#0a6fe0', text: '#6cb6ff', on: '#ffffff' }
}
const look: Look = {
  platform: mac ? 'darwin' : 'win32', theme: dark ? 'dark' : 'light', material: (q.get('material') as Look['material'] | null) ?? 'solid',
  accent: accents[mac ? (dark ? 'macDark' : 'mac') : dark ? 'winDark' : 'win'], reduceTransparency: false
}
const listeners = new Set<(l: Look) => void>()

declare global { interface Window { pushLook: (l: Partial<Look>) => void; notes: string[] } }
window.notes = []
window.pushLook = l => { for (const f of listeners) f({ ...look, ...l }) }
window.bridge = {
  call: async (name: string) => {
    if (name === 'app:look' && !q.has('fail')) return look
    if (name === 'app:symbols') return {} // Fuera de una Mac no hay símbolos: se usan los dibujos propios
    throw new Error(`La galería no responde ${name}`)
  },
  on: (_: string, fn: (l: Look) => void) => { listeners.add(fn); return () => { listeners.delete(fn) } }
} as unknown as Bridge
