import { randomUUID } from 'node:crypto'
import type { Display, WebContents } from 'electron'
import { newDoc, type Rect } from '../../shared/doc'
import { partialNote, topAt } from '../../shared/windows'
import type { Action, ActionResult, CaptureDraft, CaptureMeta, CaptureMode, CaptureRequest, CursorPatch, OverlayBegin, Pixels, WindowInfo } from '../../shared/types'
import type { Actions, CapturePlatform, CaptureSession, CaptureStore, Recognizer, SettingsStore, Shell } from '../contracts'
import { compose, crop, paste } from '../platform/pixels'
import type { Countdown } from './countdown'
import { clampRegion, cursorOn, isUncovered, relative, windowsOn } from './geometry'
import type { OverlayPool } from './overlays'

/** Quién pidió la captura. Completa se oculta antes y vuelve después. */
export type Origin = 'hotkey' | 'full'

interface Screen { display: Display; bounds: Rect; frame: Pixels }
interface Shot { screens: Screen[]; pointer: number; cursor: CursorPatch | null; windows: WindowInfo[]; foreground: string | null }
interface Current { id: string; phase: 'preparing' | 'open' | 'finishing'; origin: Origin; shot: Shot | null; restore: () => void }

export interface SessionDeps {
  platform: CapturePlatform
  overlays: OverlayPool
  countdown: Countdown
  settings: Pick<SettingsStore, 'get'>
  captures: Pick<CaptureStore, 'add' | 'hold' | 'release'>
  reader: Pick<Recognizer, 'warm'>
  actions: Pick<Actions, 'runAll'>
  shell: Pick<Shell, 'toast'>
  lastRegion: { get(): Rect | null; set(r: Rect): void }
  /** Saca de la pantalla lo propio que no debe salir en la foto; devuelve cómo reponerlo. null = nada que esperar. */
  prepare(origin: Origin): Promise<() => void> | null
  /** Falta el permiso de grabación de pantalla (macOS). */
  askPermission(): Promise<void>
  log(e: unknown): void
}

export interface Session extends CaptureSession {
  start(req: CaptureRequest, origin?: Origin): Promise<void>
  /** Con `giveBack` en false el foco queda en la app, porque enseguida se abre una ventana propia. */
  cancel(giveBack?: boolean): void
  painted(from: WebContents, session: string): void
  cancelFrom(session: string): void
  alive(from: WebContents): void
  focus(from: WebContents, session: string): void
  grabWindow(session: string, windowId: string): Promise<Pixels | null>
  allMonitors(session: string, cursor: boolean): Pixels
  finish(session: string, draft: CaptureDraft, actions: Action[]): Promise<ActionResult[]>
  restart(session: string, req: CaptureRequest): Promise<void>
}

const NOTHING = (): void => {}
/** Abren una ventana o un cuadro propio: el foco no tiene que volver al otro programa. */
const KEEPS_FOCUS: Action[] = ['edit', 'save-as', 'upload']
const SETTLE = 150

export function createCaptureSession(d: SessionDeps): Session {
  const { platform, overlays, settings, log } = d
  let current: Current | null = null

  const fail = (e: unknown): void => {
    log(e)
    d.shell.toast({ id: null, kind: 'error', title: 'No se pudo capturar', detail: e instanceof Error ? e.message : String(e) })
  }

  /** Cierra la sesión sin dejar nada en pantalla. Es seguro llamarla en cualquier momento. */
  function end(c: Current, giveBack = true): void {
    if (current !== c) return
    current = null
    d.countdown.cancel()
    overlays.end(c.id)
    if (giveBack && c.phase !== 'preparing' && c.origin !== 'full' && c.shot?.foreground) platform.focusWindow(c.shot.foreground)
    c.shot = null
    c.restore()
  }

  function open(id: string): Current & { shot: Shot } {
    if (!current || current.id !== id || current.phase !== 'open' || !current.shot) throw new Error('Esa captura ya se cerró. Empezá una nueva.')
    return current as Current & { shot: Shot }
  }

  async function shoot(): Promise<Shot> {
    // Lo primero son los píxeles; GDI es síncrono, así que el orden de estas llamadas es el orden real
    const displays = platform.displays(), pointer = platform.pointerDisplay()
    const [screens, cursor, windows] = await Promise.all([
      Promise.all(displays.map(async display => ({ display, bounds: platform.physicalBounds(display), frame: await platform.grabDisplay(display) }))),
      platform.grabCursor().catch((e: unknown) => { log(e); return null }),
      platform.listWindows().catch((e: unknown) => { log(e); return [] as WindowInfo[] })
    ])
    return { screens, cursor, windows, foreground: platform.foregroundWindow(), pointer: Math.max(0, displays.findIndex(x => x.id === pointer.id)) }
  }

  function everything(shot: Shot, cursor: boolean): Pixels {
    const { bounds, frame } = compose(shot.screens)
    if (cursor && shot.cursor) paste(frame, shot.cursor, shot.cursor.x - bounds.x, shot.cursor.y - bounds.y)
    return frame
  }

  function area(shot: Shot, screen: number, region: Rect | null, cursor: boolean): Pixels {
    const s = shot.screens[screen]!
    const px = crop(s.frame, region ? relative(region, s.bounds) : { x: 0, y: 0, w: s.frame.width, h: s.frame.height })
    if (!px) throw new Error('La región quedó fuera de la pantalla. Elegí una nueva.')
    const at = region ?? s.bounds
    if (cursor && shot.cursor) paste(px, shot.cursor, shot.cursor.x - at.x, shot.cursor.y - at.y)
    return px
  }

  /** Capturas que no necesitan interfaz. null = hay que mostrar la capa. */
  async function direct(mode: CaptureMode, shot: Shot): Promise<{ base: Pixels; meta: CaptureMeta; note?: string } | null> {
    const cursor = settings.get().capture.includeCursor
    const monitors = shot.screens.map(s => s.bounds)
    const front = shot.windows.find(w => w.id === shot.foreground)
    const meta = (screen: number, region: Rect | null, from = front): CaptureMeta =>
      ({ mode, app: from?.app ?? '', title: from?.title ?? '', scaleFactor: shot.screens[screen]!.display.scaleFactor, region })

    if (mode === 'fullscreen') return { base: everything(shot, cursor), meta: meta(shot.pointer, null) }
    if (mode === 'monitor') return { base: area(shot, shot.pointer, null, cursor), meta: meta(shot.pointer, null) }
    if (mode === 'last-region') {
      const last = clampRegion(d.lastRegion.get(), monitors)
      return last && { base: area(shot, last.monitor, last.region, cursor), meta: meta(last.monitor, last.region) }
    }
    if (mode === 'window' && front) {
      const seen = clampRegion(front.bounds, monitors)
      if (!seen) return null
      const m = meta(seen.monitor, null)
      // La imagen congelada es exactamente lo que se veía; volver a pedirla solo hace falta si algo la tapaba
      if (!isUncovered(front, shot.windows, monitors)) {
        const base = await platform.grabWindow(front.id)
        if (base) {
          const c = shot.cursor
          if (cursor && c && topAt(shot.windows, c) === front) paste(base, c, c.x - front.bounds.x, c.y - front.bounds.y)
          return { base, meta: m }
        }
        return { base: area(shot, seen.monitor, seen.region, cursor), meta: m, note: partialNote(front, shot.windows) }
      }
      return { base: area(shot, seen.monitor, seen.region, cursor), meta: m }
    }
    return null
  }

  function begins(id: string, req: CaptureRequest, shot: Shot): { display: Display; data: OverlayBegin }[] {
    const monitors = shot.screens.map(s => s.bounds), last = clampRegion(d.lastRegion.get(), monitors)
    const mode = req.mode === 'last-region' && !last ? 'region' : req.mode
    // La última región se abre ya elegida: la barra y el teclado van a su monitor, no al del puntero
    const front = mode === 'last-region' && last ? last.monitor : shot.pointer
    return shot.screens.map((s, i) => ({
      display: s.display,
      data: {
        session: id, displayId: s.display.id, bounds: s.bounds, scaleFactor: s.display.scaleFactor, frame: s.frame,
        cursor: cursorOn(shot.cursor, s.bounds), includeCursor: settings.get().capture.includeCursor,
        windows: windowsOn(shot.windows, s.bounds), active: i === front, intent: req.intent, mode,
        lastRegion: last?.monitor === i ? relative(last.region, s.bounds) : null, monitors: shot.screens.length
      }
    }))
  }

  async function run(c: Current, req: CaptureRequest): Promise<void> {
    if (platform.permission() === 'denied') {
      end(c)
      // macOS contesta "denied" también cuando nunca preguntó: sin este pedido, la app no aparece en la lista de Ajustes
      platform.requestPermission?.()
      await d.askPermission()
      return
    }
    const ready = c.restore === NOTHING ? d.prepare(c.origin) : null
    if (ready) {
      c.restore = await ready
      if (current !== c) { c.restore(); return }
    }
    if (req.intent === 'text') d.reader.warm()
    const delay = req.delay ?? settings.get().capture.delay
    if (delay > 0 && !await d.countdown.run(delay, platform.pointerDisplay())) { end(c); return }
    if (current !== c) return
    const shot = await shoot()
    if (current !== c) return
    c.shot = shot
    const done = req.intent === 'direct' || req.intent === 'text' ? await direct(req.mode, shot) : null
    if (current !== c) return
    if (!done) {
      c.phase = 'open'
      await overlays.begin(c.id, begins(c.id, req, shot))
      return
    }
    end(c)
    if (done.meta.region) d.lastRegion.set(done.meta.region)
    const ref = await d.captures.add({ base: done.base, doc: newDoc(done.base.width, done.base.height), flat: null, meta: done.meta })
    await d.actions.runAll(ref.id, req.intent === 'text' ? ['text'] : settings.get().direct, done.note)
  }

  async function start(req: CaptureRequest, origin: Origin = 'hotkey', restore = NOTHING): Promise<void> {
    if (current) return
    const c: Current = { id: randomUUID(), phase: 'preparing', origin, shot: null, restore }
    current = c
    try { await run(c, req) } catch (e) {
      end(c)
      fail(e)
    }
  }

  overlays.onBroken(reason => {
    const c = current
    if (!c) return
    end(c)
    if (reason) fail(new Error(`${reason} Podés capturar de nuevo.`))
  })

  return {
    start: (req, origin) => start(req, origin),
    active: () => current !== null,
    cancel(giveBack = true) { if (current) end(current, giveBack) },
    painted: (from, id) => overlays.painted(from, id),
    alive: from => overlays.alive(from),
    focus: (from, id) => overlays.focus(from, id),
    cancelFrom(id) { if (current?.id === id) end(current) },
    async grabWindow(id, windowId) {
      const { shot } = open(id)
      return shot.windows.some(w => w.id === windowId) ? platform.grabWindow(windowId) : null
    },
    allMonitors: (id, cursor) => everything(open(id).shot, cursor),
    async finish(id, draft, actions) {
      const c = open(id)
      c.phase = 'finishing'
      let ref
      try { ref = await d.captures.add(draft) } catch (e) {
        c.phase = 'open' // la capa sigue abierta: el usuario no pierde lo que dibujó
        throw e
      }
      if (draft.meta.region) d.lastRegion.set(draft.meta.region)
      end(c, !actions.some(a => KEEPS_FOCUS.includes(a)))
      // Si va al editor, la suelta el editor cuando termina; si no, lo tapado queda tapado apenas se entrega
      const closes = !actions.includes('edit')
      if (closes) d.captures.hold(ref.id)
      try { return await d.actions.runAll(ref.id, actions) } finally { if (closes) d.captures.release(ref.id) }
    },
    async restart(id, req) {
      const c = open(id), { restore } = c
      c.restore = NOTHING // Completa sigue oculta entre una sesión y la otra
      end(c)
      // Las capas ya son invisibles, pero Windows tarda un cuadro en dejar de dibujarlas
      await new Promise(r => setTimeout(r, SETTLE))
      if (current) restore()
      else await start(req, c.origin, restore)
    }
  }
}
