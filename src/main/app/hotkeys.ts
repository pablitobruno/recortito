import type { HotkeyId, HotkeyStatus } from '../../shared/types'
import { windowsKeys } from '../../shared/windows-keys'
import type { Hotkeys, SettingsStore } from '../contracts'
import { swapFor, type KeySwap, type Swap } from './key-swap'

/** Lo que se usa de globalShortcut; en modo de prueba se reemplaza para no tocar el teclado real. */
export interface Registrar { register(accelerator: string, fn: () => void): boolean; unregister(accelerator: string): void }

const TEST_MS = 10_000
/** Si la ventana que graba un atajo se cierra sin avisar, los atajos vuelven solos. */
const SUSPEND_MS = 60_000

const ALIASES: Record<string, string> = {
  ctrl: 'control', cmd: 'command', cmdorctrl: 'commandorcontrol', option: 'alt', meta: 'super', plus: '+',
  enter: 'return', esc: 'escape'
}
const MODS = ['command', 'control', 'alt', 'altgr', 'shift', 'super']

/** Forma única para comparar: "Shift+Ctrl+a" y "Control+Shift+A" son el mismo atajo. */
export function normalize(accelerator: string, platform: string = process.platform): string {
  const parts = accelerator.split('+').map(p => p.trim().toLowerCase()).map(p => ALIASES[p] ?? p)
    .map(p => p === 'commandorcontrol' ? (platform === 'darwin' ? 'command' : 'control') : p)
  const mods = MODS.filter(m => parts.includes(m)), keys = parts.filter(p => !MODS.includes(p))
  return [...mods, ...keys].join('+')
}

export interface HotkeysDeps {
  settings: Pick<SettingsStore, 'get' | 'set'>
  registrar: Registrar
  /** Solo en Windows: retiene las combinaciones que el sistema no entrega. */
  swap?: KeySwap | null
  actions: Record<HotkeyId, () => void>
  onStatus(list: HotkeyStatus[]): void
  log(e: unknown): void
}

export function createHotkeys({ settings, registrar, swap = null, actions, onStatus, log }: HotkeysDeps): Hotkeys & { stop(): void } {
  const ids = Object.keys(actions) as HotkeyId[]
  /** `real` es todo lo que quedó registrado: la combinación y, si se reemplaza, su sustituta. */
  const owned = new Map<HotkeyId, { accelerator: string; real: string[]; swap: Swap | null }>()
  /** Combinaciones de Windows que pasan a una acción además de su propio atajo. */
  let extras: { real: string; swap: Swap }[] = []
  const waiting = new Map<HotkeyId, (ok: boolean) => void>()
  let states: HotkeyStatus[] = ids.map(id => ({ id, accelerator: null, state: 'off' }))
  let resume: NodeJS.Timeout | null = null
  let saving = false

  const fire = (id: HotkeyId): void => {
    const test = waiting.get(id)
    if (test) test(true)
    else actions[id]()
  }

  const replacing = (): boolean => swap !== null && settings.get().replaceWindows && !swap.broken()

  function register(id: HotkeyId, accelerator: string): 'ok' | 'taken' | 'invalid' {
    const other = replacing() ? swapFor(accelerator) : null, real: string[] = []
    try {
      // La original también se registra: sobre un programa abierto como administrador no hay reemplazo. Donde lo hay, no llega: no se dispara dos veces
      for (const a of other ? [other.accelerator, accelerator] : [accelerator]) if (registrar.register(a, () => fire(id))) real.push(a)
      if (!real.length) return 'taken'
    } catch (e) {
      // Electron lanza una excepción cuando no entiende la combinación
      log(e)
      return 'invalid'
    }
    owned.set(id, { accelerator, real, swap: other && real.includes(other.accelerator) ? other.swap : null })
    return 'ok'
  }

  function release(id: HotkeyId): void {
    const a = owned.get(id)
    if (a === undefined) return
    for (const r of a.real) registrar.unregister(r)
    owned.delete(id)
  }

  function releaseExtras(): void {
    for (const e of extras) registrar.unregister(e.real)
    extras = []
  }
  const clear = (): void => { for (const id of ids) release(id); releaseExtras() }

  function takeWindowsKeys(used: Set<string>): void {
    if (!replacing()) return
    for (const { accelerator, id } of windowsKeys) {
      const other = swapFor(accelerator)
      if (!other || used.has(normalize(accelerator))) continue
      if (registrar.register(other.accelerator, () => fire(id))) extras.push({ real: other.accelerator, swap: other.swap })
      else log(`No se pudo reemplazar ${accelerator}: otro programa usa ${other.accelerator}.`)
    }
  }

  /** El proceso retiene solo lo que quedó registrado: si no, la tecla no haría nada. */
  function syncSwap(): void {
    // Mientras se graba no se toca: la persona puede tener la tecla apretada
    if (!swap || resume) return
    if (!settings.get().replaceWindows) swap.stop()
    else swap.set([...[...owned.values()].flatMap(o => o.swap ? [o.swap] : []), ...extras.map(e => e.swap)])
  }

  function apply(): HotkeyStatus[] {
    clear()
    const wanted = settings.get().hotkeys, used = new Set<string>()
    states = ids.map((id): HotkeyStatus => {
      const accelerator = wanted[id]
      if (!accelerator) return { id, accelerator: null, state: 'off' }
      const key = normalize(accelerator)
      if (used.has(key)) return { id, accelerator, state: 'duplicate' }
      const state = register(id, accelerator)
      if (state === 'ok') used.add(key)
      return { id, accelerator, state }
    })
    takeWindowsKeys(used)
    syncSwap()
    if (resume) clear()
    onStatus(states)
    return states
  }

  function suspend(on: boolean): void {
    const was = resume !== null
    if (resume) { clearTimeout(resume); resume = null }
    if (on) {
      // Las teclas siguen reemplazadas: el grabador recibe la sustituta y no se abre Recortes
      clear()
      resume = setTimeout(() => suspend(false), SUSPEND_MS)
    } else if (was) apply()
  }

  return {
    apply: () => saving ? states : apply(),
    status: () => states,
    set(id, accelerator) {
      const done = (s: HotkeyStatus): HotkeyStatus => {
        // El guardado dispara onChange, que volvería a registrar todo a mitad de camino
        saving = true
        try { settings.set({ hotkeys: { [id]: s.accelerator } }) } finally { saving = false; apply() }
        return states.find(x => x.id === id) ?? s
      }
      if (!accelerator) return done({ id, accelerator: null, state: 'off' })
      const key = normalize(accelerator)
      if (states.some(s => s.id !== id && s.accelerator && normalize(s.accelerator) === key)) return { id, accelerator, state: 'duplicate' }
      const before = owned.get(id)?.accelerator
      if (before !== undefined && normalize(before) === key) return done({ id, accelerator, state: 'ok' })
      release(id)
      // La combinación puede ser una de las que se toman de Windows: elegida a mano, tiene prioridad
      releaseExtras()
      const state = register(id, accelerator)
      if (state === 'ok') return done({ id, accelerator, state })
      apply()
      return { id, accelerator, state }
    },
    suspend,
    test(id) {
      if (!id) for (const end of [...waiting.values()]) end(false)
      else waiting.get(id)?.(false)
      if (!id || !owned.has(id)) return Promise.resolve(false)
      return new Promise(done => {
        const finish = (ok: boolean): void => { clearTimeout(timer); waiting.delete(id); done(ok) }
        const timer = setTimeout(() => finish(false), TEST_MS)
        waiting.set(id, finish)
      })
    },
    stop() {
      if (resume) clearTimeout(resume)
      resume = null
      for (const end of [...waiting.values()]) end(false)
      clear()
      swap?.stop()
    }
  }
}

/** Registro en memoria para pruebas: `press` simula la tecla sin tocar el teclado del usuario. */
export function fakeRegistrar(): Registrar & { press(accelerator: string): boolean } {
  const map = new Map<string, () => void>()
  return {
    register(a, fn) {
      if (!a.trim()) throw new TypeError(`Atajo inválido: ${a}`)
      const k = normalize(a)
      if (map.has(k)) return false
      map.set(k, fn)
      return true
    },
    unregister: a => { map.delete(normalize(a)) },
    press(a) { const fn = map.get(normalize(a)); fn?.(); return fn !== undefined }
  }
}
