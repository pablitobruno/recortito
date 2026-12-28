import { app } from './app.svelte'
import type { Way } from './modes'

const KEY = 'captura.modo'

/** Cómo captura lo que se inicia desde esta ventana. Lo comparten la sección Captura y el botón «Nueva captura». */
class Take {
  way = $state<Way>(localStorage.getItem(KEY) === 'direct' ? 'direct' : 'lite')
  private chosen = $state.raw<{ delay: number; over: number } | null>(null)
  /** No cambia el retardo de los atajos, que se elige en Configuración. Cambiarlo allá vuelve a valer también acá. */
  get delay(): number { const now = app.settings.capture.delay; return this.chosen?.over === now ? this.chosen.delay : now }
  set delay(delay: number) { this.chosen = { delay, over: app.settings.capture.delay } }
  go(way: Way): void {
    this.way = way
    localStorage.setItem(KEY, way)
  }
}
export const take = new Take()

export const delays = [0, 3, 5, 10] as const
