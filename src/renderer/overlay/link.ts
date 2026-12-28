// Las capas de los distintos monitores comparten la elección por un canal del mismo origen: main no participa.
import type { ColorFormat } from '../../shared/settings'

export type PickMode = 'region' | 'freehand' | 'window' | 'monitor'
export type Purpose = 'capture' | 'text' | 'color'
/** Lo que se elige en la barra y vale para todos los monitores. */
export interface Choice { mode: PickMode; purpose: Purpose; pointer: boolean; format: ColorFormat }

export type Message =
  /** Cada capa se presenta al empezar; `ask` pide que las demás contesten. */
  | { t: 'hello'; hasLast: boolean; ask: boolean }
  | { t: 'choice'; choice: Choice }
  /** Alguien está arrastrando: la barra se esconde. */
  | { t: 'drag'; on: boolean }
  /** `locked`: ya hay algo dibujado y no se puede empezar en otro monitor. */
  | { t: 'edit'; on: boolean; locked: boolean }
  | { t: 'take-last' }
  /** Esc o clic derecho en un monitor donde no se está editando. */
  | { t: 'back' }

export class Link {
  private readonly channel = new BroadcastChannel('recortito-lite')
  private session = ''
  constructor(private readonly heard: (m: Message) => void) {
    this.channel.onmessage = (e: MessageEvent<{ session: string; m: Message }>) => { if (e.data.session === this.session) this.heard(e.data.m) }
  }
  join(session: string): void { this.session = session }
  say(m: Message): void { if (this.session) this.channel.postMessage({ session: this.session, m }) }
}
