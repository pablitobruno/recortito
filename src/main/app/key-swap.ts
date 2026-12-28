import { standIns } from '../../shared/windows-keys'
import { normalize } from './hotkeys'

/** Una combinación retenida (`vk` con `mods`) y la tecla que la reemplaza (`to`), con los códigos de Windows. */
export interface Swap { vk: number; mods: number; to: number }

export interface KeySwap {
  /** Reemplaza la lista completa. Vacía, no se escucha el teclado. */
  set(swaps: Swap[]): void
  /** Windows puede haber desconectado la escucha, por ejemplo al suspender. */
  refresh(): void
  /** Falló varias veces seguidas y no se vuelve a intentar hasta apagar y prender la opción. */
  broken(): boolean
  stop(): void
}

const TARGETS: Record<string, { vk: number; key: string; to: number }> = {
  printscreen: { vk: 0x2c, key: standIns.PrintScreen, to: 0x82 },
  s: { vk: 0x53, key: standIns.S, to: 0x81 },
  t: { vk: 0x54, key: standIns.T, to: 0x80 }
}
const BITS: Record<string, number> = { alt: 1, control: 2, shift: 4, super: 8 }

/** Con qué se registra en su lugar una combinación que Windows no entrega, o null si se puede registrar tal cual. */
export function swapFor(accelerator: string): { accelerator: string; swap: Swap } | null {
  const parts = normalize(accelerator, 'win32').split('+'), key = parts.pop()!, target = TARGETS[key]
  if (!target || parts.some(p => !BITS[p])) return null
  const mods = parts.reduce((n, p) => n | BITS[p]!, 0)
  if (key !== 'printscreen' && mods !== (BITS.super! | BITS.shift!)) return null
  return { accelerator: [...parts, target.key].join('+'), swap: { vk: target.vk, mods, to: target.to } }
}

export interface SwapProcess { on(event: 'exit', fn: (code: number) => void): unknown; kill(): boolean }

const STABLE_MS = 30_000
const TRIES = 3

export function createKeySwap({ fork, onBroken, log }: { fork(swaps: Swap[]): SwapProcess; onBroken(): void; log(e: unknown): void }): KeySwap {
  let wanted: Swap[] = [], running: SwapProcess | null = null, failures = 0

  function start(): void {
    const born = Date.now(), p = fork(wanted)
    running = p
    p.on('exit', code => {
      if (running !== p) return
      running = null
      log(`Se cerró el proceso que reemplaza los atajos de Windows (código ${code}).`)
      failures = Date.now() - born > STABLE_MS ? 1 : failures + 1
      if (failures < TRIES) start()
      else onBroken()
    })
  }
  function end(): void { const p = running; running = null; p?.kill() }

  return {
    set(list) {
      // Ordenada y sin repetir: si es la misma, el proceso sigue y no se escapa ninguna tecla
      const swaps = [...new Map(list.map(s => [s.mods << 8 | s.vk, s])).entries()].sort(([a], [b]) => a - b).map(([, s]) => s)
      if (JSON.stringify(swaps) === JSON.stringify(wanted) && (running || !swaps.length)) return
      wanted = swaps
      end()
      if (swaps.length) start()
    },
    refresh() { if (running) { end(); start() } },
    broken: () => failures >= TRIES,
    stop() { wanted = []; failures = 0; end() }
  }
}
