import { BrowserWindow, app, type BrowserWindowConstructorOptions, type Rectangle, type WebContents, type WebFrameMain } from 'electron'
import type { EventName, Events } from '../../shared/ipc'
import { ORIGIN } from './protocol'

export type Role = 'overlay' | 'full' | 'pin' | 'toast' | 'countdown'

/** Fábrica única de ventanas: todas salen con el mismo encierro y registradas con su función. */
export interface WindowKit {
  open(role: Role, options: BrowserWindowConstructorOptions): BrowserWindow
  /** Termina cuando la página está por montarse. Los avisos que lleguen antes de que escuche los guarda el preload. */
  load(win: BrowserWindow, page: Role): Promise<void>
  /** La página pidió su aspecto: es lo último que espera antes de montarse. */
  looked(contents: WebContents): void
  /** Muestra la ventana; en modo de prueba nunca toma el foco. */
  show(win: BrowserWindow, focus: boolean): void
  /** Corre la posición fuera de la pantalla en modo de prueba. */
  place(r: Rectangle): Rectangle
  send<K extends EventName>(win: BrowserWindow, name: K, data: Events[K]): void
  broadcast<K extends EventName>(name: K, data: Events[K], roles?: Role[]): void
  /** Función de la ventana que manda un mensaje, o null si no es una página propia. */
  roleOf(contents: WebContents, frame: WebFrameMain | null): Role | null
  all(role: Role): BrowserWindow[]
  quitting(): boolean
}

const LOOK_TIMEOUT = 1500

/**
 * Lejos de cualquier escritorio real y con lugar para varias pantallas inventadas. Windows guarda las posiciones en 16 bits
 * de píxeles físicos: más lejos, con escala 125 % o mayor, las recorta y cambia también el tamaño.
 */
const FAR = -10000

export interface WindowKitOptions { preload: string; icon: string | null; devUrl: string | null; offscreen: boolean; quitting(): boolean }

export function createWindowKit({ preload, icon, devUrl, offscreen, quitting }: WindowKitOptions): WindowKit {
  const roles = new Map<number, Role>()
  const looks = new Map<number, () => void>()
  const base = devUrl ?? ORIGIN
  const home = new URL(base).origin

  /** new URL('app://…').origin es "null": se compara protocolo y servidor. */
  const own = (url: string): boolean => {
    if (!URL.canParse(url)) return false
    const u = new URL(url)
    return devUrl ? u.origin === home : u.protocol === 'app:' && u.host === 'recortito'
  }

  return {
    open(role, options) {
      const win = new BrowserWindow({
        show: false, ...(icon ? { icon } : {}), ...options,
        webPreferences: {
          ...options.webPreferences, preload, sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true,
          webviewTag: false, spellcheck: false, navigateOnDragDrop: false, devTools: !app.isPackaged
        }
      })
      const wc = win.webContents, id = wc.id
      roles.set(id, role)
      wc.once('destroyed', () => roles.delete(id))
      wc.setWindowOpenHandler(() => ({ action: 'deny' }))
      wc.on('will-navigate', e => e.preventDefault())
      wc.on('will-frame-navigate', e => e.preventDefault())
      wc.on('will-redirect', e => e.preventDefault())
      return win
    },
    async load(win, page) {
      if (page === 'countdown') { await win.loadURL(`${ORIGIN}/countdown`); return }
      const id = win.webContents.id
      let timer: NodeJS.Timeout | undefined
      const looked = new Promise<void>(done => {
        looks.set(id, done)
        timer = setTimeout(done, LOOK_TIMEOUT)
      })
      try {
        await win.loadURL(`${base}/${page}/index.html`)
        await looked
      } finally {
        clearTimeout(timer)
        looks.delete(id)
      }
    },
    looked(contents) { looks.get(contents.id)?.() },
    show(win, focus) {
      if (!focus || offscreen) { win.showInactive(); return }
      win.show()
      win.focus()
    },
    place: r => offscreen ? { ...r, x: r.x + FAR } : r,
    send(win, name, data) { if (!win.isDestroyed() && !win.webContents.isDestroyed()) win.webContents.send(name, data) },
    broadcast(name, data, only) {
      for (const win of BrowserWindow.getAllWindows()) {
        const role = roles.get(win.webContents.id)
        if (role && role !== 'countdown' && (!only || only.includes(role))) win.webContents.send(name, data)
      }
    },
    roleOf(contents, frame) {
      const role = roles.get(contents.id)
      return role && frame && frame.parent === null && own(frame.url) ? role : null
    },
    all: role => BrowserWindow.getAllWindows().filter(w => roles.get(w.webContents.id) === role),
    quitting
  }
}
