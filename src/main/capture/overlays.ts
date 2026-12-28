import type { BrowserWindow, Display, WebContents } from 'electron'
import type { OverlayBegin } from '../../shared/types'
import type { WindowKit } from '../app/windows'

const PAINT_TIMEOUT = 5000
const PING_EVERY = 2000
/** Respuestas seguidas que pueden faltar. Se cuentan respuestas y no horas: al volver de una suspensión no hay que cerrar nada. */
const MAX_MISSED = 4
/** Tiempo para que la página limpie la imagen, ya invisible, antes de ocultar la ventana. */
const CLEAR_MS = 80

const TWO_FRAMES = 'new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(1))))'

interface Overlay {
  win: BrowserWindow
  ready: Promise<void>
  /** Identifica el monitor y su geometría: si algo cambia, la capa se rehace. */
  key: string
  painted: (() => void) | null
  /** Momentos de los últimos Esc que la página no dijo haber usado. */
  escs: number[]
  missed: number
  hiding: NodeJS.Timeout | null
}

export interface OverlayPool {
  /** Crea, ajusta o descarta capas para que haya una por monitor. */
  sync(): void
  /** Muestra las capas a medida que pintan. Falla si alguna no responde a tiempo. */
  begin(session: string, items: { display: Display; data: OverlayBegin }[]): Promise<void>
  painted(from: WebContents, session: string): void
  /** Saca las capas de la pantalla de inmediato y les pide que limpien la imagen. */
  end(session: string): void
  /** La página usó el último Esc. */
  alive(from: WebContents): void
  /** Le da el teclado a la capa que lo pide. */
  focus(from: WebContents, session: string): void
  /** Avisa que la interfaz de la sesión dejó de ser confiable. */
  onBroken(fn: (reason: string) => void): void
  destroy(): void
}

export interface OverlayDeps {
  kit: WindowKit
  displays(): Display[]
  log(e: unknown): void
}

export function createOverlays({ kit, displays, log }: OverlayDeps): OverlayPool {
  const pool = new Map<number, Overlay>()
  let session: string | null = null
  let beat: NodeJS.Timeout | null = null
  let broken: (reason: string) => void = () => {}

  const keyOf = (d: Display): string => [d.bounds.x, d.bounds.y, d.bounds.width, d.bounds.height, d.scaleFactor].join(',')

  function drop(id: number): void {
    const o = pool.get(id)
    if (!o) return
    pool.delete(id)
    if (o.hiding) clearTimeout(o.hiding)
    if (o.win.isDestroyed()) return
    // Una página colgada no se cierra sola: primero se corta su proceso
    if (o.missed) o.win.webContents.forcefullyCrashRenderer()
    o.win.destroy()
  }

  function make(d: Display): Overlay {
    const bounds = kit.place(d.bounds)
    const win = kit.open('overlay', {
      ...bounds, frame: false, thickFrame: false, roundedCorners: false, resizable: false, movable: false, minimizable: false, maximizable: false,
      fullscreenable: false, skipTaskbar: true, hasShadow: false, enableLargerThanScreen: true, backgroundColor: '#000000',
      webPreferences: { backgroundThrottling: false },
      // En macOS, solo un panel se ve sobre otra app en pantalla completa mientras Recortito está en el Dock
      ...(process.platform === 'darwin' ? { type: 'panel' } : {})
    })
    win.setAlwaysOnTop(true, 'screen-saver')
    if (process.platform === 'darwin') win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true })
    // El constructor recorta la ventana al área de trabajo y deja la barra de tareas afuera
    win.setBounds(bounds)
    const o: Overlay = { win, key: keyOf(d), painted: null, escs: [], missed: 0, hiding: null, ready: kit.load(win, 'overlay') }
    o.ready.catch(e => log(e))
    const fail = (reason: string): void => {
      if (pool.get(d.id) === o) drop(d.id)
      if (session) broken(reason)
      else setTimeout(sync, 1000)
    }
    win.webContents.on('render-process-gone', (_, info) => { log(new Error(`Capa de captura caída: ${info.reason}`)); fail('La interfaz de captura se cerró por un error.') })
    win.on('unresponsive', () => fail('La interfaz de captura dejó de responder.'))
    win.on('close', e => { if (!kit.quitting()) { e.preventDefault(); if (session) broken('') } })
    // Salida de emergencia que no depende de la página: tres Esc seguidos que nadie usó
    win.webContents.on('before-input-event', (_, input) => {
      if (input.type !== 'keyDown' || input.isAutoRepeat) return
      o.escs = input.key === 'Escape' ? [...o.escs.filter(t => Date.now() - t < 1500), Date.now()] : []
      if (o.escs.length >= 3 && session) { o.escs = []; broken('') }
    })
    return o
  }

  function sync(): void {
    if (kit.quitting()) return
    const now = displays()
    for (const [id, o] of pool) {
      const d = now.find(x => x.id === id)
      if (!d || keyOf(d) !== o.key || o.win.isDestroyed()) drop(id)
    }
    for (const d of now) if (!pool.has(d.id)) pool.set(d.id, make(d))
  }

  async function reveal(o: Overlay, d: Display, active: boolean): Promise<void> {
    if (o.hiding) { clearTimeout(o.hiding); o.hiding = null; o.win.hide() }
    // Repetirlo evita medidas equivocadas entre monitores con distinta escala
    o.win.setBounds(kit.place(d.bounds))
    o.win.setIgnoreMouseEvents(false)
    // El primer cuadro de una ventana recién mostrada puede salir negro: aparece transparente y se descubre ya dibujada
    o.win.setOpacity(0)
    kit.show(o.win, active)
    await o.win.webContents.executeJavaScript(TWO_FRAMES)
    if (!o.win.isDestroyed() && !o.hiding) o.win.setOpacity(1)
  }

  function heartbeat(): void {
    const id = session
    for (const o of pool.values()) o.missed = 0
    beat = setInterval(() => {
      if (session !== id) return
      const hung = [...pool].filter(([, o]) => o.missed >= MAX_MISSED)
      if (hung.length) {
        for (const [k] of hung) drop(k)
        broken('La interfaz de captura dejó de responder.')
        return
      }
      for (const o of pool.values()) {
        o.missed++
        o.win.webContents.executeJavaScript('1').then(() => { o.missed = 0 }, e => { if (session === id) log(e) })
      }
    }, PING_EVERY)
  }

  return {
    sync,
    async begin(id, items) {
      session = id
      sync()
      let timer: NodeJS.Timeout | undefined
      const late = new Promise<never>((_, no) => {
        timer = setTimeout(() => no(new Error('La interfaz de captura tardó demasiado en aparecer. Probá de nuevo.')), PAINT_TIMEOUT)
      })
      const one = async ({ display, data }: (typeof items)[number]): Promise<void> => {
        const o = pool.get(display.id)
        if (!o) throw new Error('Falta la capa de captura de un monitor. Probá de nuevo.')
        await o.ready
        if (session !== id) return
        const painted = new Promise<void>(ok => { o.painted = ok })
        kit.send(o.win, 'overlay:begin', data)
        await painted
        if (session === id && !o.win.isDestroyed()) await reveal(o, display, data.active)
      }
      try {
        await Promise.race([Promise.all(items.map(one)), late])
        if (session === id) heartbeat()
      } catch (e) {
        // Se canceló mientras tanto: el problema ya no es de nadie, y las capas pueden ser de la sesión siguiente
        if (session !== id) return
        // Una capa que no contestó no se reutiliza
        for (const [k, o] of pool) if (o.painted) drop(k)
        throw e
      } finally { clearTimeout(timer) }
    },
    painted(from, id) {
      if (id !== session) return
      for (const o of pool.values()) if (o.win.webContents === from) { o.painted?.(); o.painted = null }
    },
    alive(from) { for (const o of pool.values()) if (o.win.webContents === from) o.escs = [] },
    focus(from, id) {
      if (id !== session) return
      for (const o of pool.values()) if (o.win.webContents === from && !o.win.isFocused()) kit.show(o.win, true)
    },
    end(id) {
      if (session !== id) return
      session = null
      if (beat) { clearInterval(beat); beat = null }
      for (const o of pool.values()) {
        o.painted?.() // quien esperaba sigue y ve que la sesión ya no existe
        o.painted = null
        if (o.win.isDestroyed()) continue
        if (o.win.isVisible()) {
          // Invisible ya mismo; la página limpia su imagen y recién después se oculta, así la próxima vez no asoma la anterior
          o.win.setOpacity(0)
          o.win.setIgnoreMouseEvents(true)
          o.hiding = setTimeout(() => {
            o.hiding = null
            if (o.win.isDestroyed()) return
            o.win.hide()
            o.win.setIgnoreMouseEvents(false)
          }, CLEAR_MS)
        }
        kit.send(o.win, 'overlay:end', { session: id })
      }
      setTimeout(sync, CLEAR_MS * 2)
    },
    onBroken(fn) { broken = fn },
    destroy() { for (const id of [...pool.keys()]) drop(id) }
  }
}
