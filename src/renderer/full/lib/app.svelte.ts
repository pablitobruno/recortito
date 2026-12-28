import { call, on } from '../../common'
import type { DeepPartial, Settings } from '../../../shared/settings'
import type { AppInfo, FullSection, HotkeyStatus, Leaving, ReleaseNote, UpdateState } from '../../../shared/types'
import { fail, notices, notify } from './notice.svelte'
import { rejected } from './patch'
import { session } from './session.svelte'
import { history } from './history.svelte'

const SEEN = 'novedades.vista'

class App {
  section = $state<FullSection>('capture')
  active = $state(true)
  /** En macOS, a pantalla completa los botones de la ventana no están. */
  fullscreen = $state(false)
  info = $state.raw<AppInfo>({ name: 'Recortito', version: '', platform: 'win32', packaged: false, updateMode: 'off', repo: null })
  settings = $state.raw<Settings>()!
  hotkeys = $state.raw<HotkeyStatus[]>([])
  updates = $state.raw<UpdateState>({ s: 'idle' })
  news = $state.raw<ReleaseNote[]>([])
  /** La bienvenida se puede volver a abrir desde Configuración. */
  welcome = $state(false)
  /** Cambia cuando main no aceptó un valor: rearma los controles para que muestren lo guardado. */
  epoch = $state(0)
  /** Subidas que esperan a que se elija un servicio en Compartir. */
  waiting = $state(0)
  /** De dónde vino la persona a elegirlo. */
  private back: FullSection | null = null
  /** Servicio del que se muestran los datos y los pasos en Compartir, sin elegirlo. */
  peek = $state('')
  private seen = $state(localStorage.getItem(SEEN))

  unseenNews = $derived(this.info.version !== '' && this.seen !== this.info.version)

  /** Por qué conviene mirar Novedades, o undefined. */
  newsBadge = $derived(
    this.updates.s === 'ready' ? 'actualización lista para instalar' : this.updates.s === 'available' ? 'hay una versión nueva' : this.unseenNews ? 'hay novedades sin leer' : undefined
  )

  async load(): Promise<void> {
    const [info, settings, hotkeys, updates, news, waiting] = await Promise.all([
      call('app:info'), call('settings:get'), call('hotkeys:status'), call('updates:state'), call('app:news'), call('share:waiting')
    ])
    Object.assign(this, { info, settings, hotkeys, updates, news })
    document.title = info.name
    this.waits(waiting)
    this.welcome = !settings.welcomed
    // En el primer uso todo es nuevo: el punto de novedades recién tiene sentido con la versión siguiente.
    if (!settings.welcomed && this.seen === null) this.markNews()
  }

  /** Una subida necesita un servicio: se elige en Compartir, y después se vuelve a donde se estaba. */
  waits(n: number): void {
    if (n && !this.waiting) {
      const from = this.section
      this.go('share')
      this.back = from === 'share' ? null : from
    }
    this.waiting = n
  }
  async answer(ok: boolean): Promise<void> {
    // La que espera puede ser la que está en el editor: se sube como se ve, con lo último que se ocultó
    // Se acepta lo que estaba a la vista: ni otra captura que llegue mientras tanto ni otro servicio
    const seen = this.waiting, { host } = this.settings.share
    if (ok) {
      session.stage?.confirmCrop()
      await session.flush()
      if (!this.waiting || host !== this.settings.share.host) return
    }
    this.waiting = await call('share:answer', ok, seen)
    // Llegó otra mientras se contestaba
    if (this.waiting) return
    const { back } = this
    this.back = null
    if (back && this.section === 'share') this.go(back)
  }

  /** Hay una subida esperando que se elija un servicio: a esa sección se va después. */
  later(section: FullSection): boolean {
    if (this.section !== 'share' || !this.waiting) return false
    this.back = section
    return true
  }
  go(section: FullSection): void {
    // Irse sin elegir es cancelar: no queda una subida esperando fuera de la vista
    if (section !== 'share' && this.section === 'share' && this.waiting) {
      const seen = this.waiting
      this.waiting = 0
      this.back = null
      call('share:answer', false, seen).catch(e => console.error('Main no recibió que se canceló la subida.', e))
    }
    if (section === 'news') this.markNews()
    if (section !== this.section) { notices.settle(); this.peek = '' }
    this.section = section
  }

  private markNews(): void {
    this.seen = this.info.version
    localStorage.setItem(SEEN, this.info.version)
  }

  /** Guarda un cambio de configuración. Devuelve false si no quedó como se pidió. */
  async change(patch: DeepPartial<Settings>): Promise<boolean> {
    try {
      const now = await call('settings:set', $state.snapshot(patch) as DeepPartial<Settings>)
      this.settings = now
      if (!rejected(patch, now).length) return true
      notify({ kind: 'error', text: 'Ese valor no se puede usar, así que quedó el anterior. Revisalo y probá de nuevo.' })
    } catch (e) { fail(e) }
    this.epoch++
    return false
  }

  hotkey(id: HotkeyStatus['id']): HotkeyStatus | undefined { return this.hotkeys.find(h => h.id === id) }
  /** El atajo, solo si funciona de verdad. */
  working(id: HotkeyStatus['id'] | undefined): string | null {
    const h = id && this.hotkey(id)
    return h && h.state === 'ok' ? h.accelerator : null
  }

  /** Empezar a usar la app también es haber visto la bienvenida: no puede volver a tapar la sección Captura. */
  skipWelcome(): void {
    if (!this.welcome) return
    // Aunque no se pueda guardar: a lo sumo vuelve a aparecer la próxima vez
    this.welcome = false
    if (!this.settings.welcomed) void this.change({ welcomed: true })
  }
}

export const app = new App()

/** Se llama una sola vez, antes de montar. */
export function listen(): void {
  on('settings', s => { app.settings = s })
  on('hotkeys:status', h => { app.hotkeys = h })
  on('updates:state', u => { app.updates = u })
  on('full:active', a => { app.active = a })
  on('full:fullscreen', f => { app.fullscreen = f })
  on('history:changed', () => { history.invalidate(); void session.recheck() })
  on('share:waiting', n => app.waits(n))
  on('full:keep', id => session.keep(id))
  on('full:leave', async () => {
    const reply = (what: Leaving): void => { call('app:leaving', what).catch(e => console.error('Main no recibió la respuesta para cerrar.', e)) }
    reply('checking')
    try { reply(await session.mayQuit(() => reply('asking')) ? 'go' : 'stay') } catch (e) {
      // Una falla de la propia pregunta no puede dejar la app sin forma de cerrarse
      console.error(e)
      reply('go')
    }
  })
  on('full:go', go => {
    const { captureId } = go
    // Que llegue otra captura no es irse de Compartir: la subida que espera sigue ahí
    if (captureId && app.later(go.section)) {
      void session.open(captureId, true).then(ok => { if (ok && app.waiting) notify({ kind: 'info', text: 'La captura quedó abierta en el Editor. Primero elegí a dónde subir la que estaba esperando.' }) })
      return
    }
    app.go(go.section)
    if (captureId) void session.open(captureId)
  })
}
