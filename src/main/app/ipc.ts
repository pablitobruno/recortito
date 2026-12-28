import { existsSync } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { isAbsolute, relative, resolve } from 'node:path'
import { clipboard, dialog, ipcMain, nativeImage, shell as system, type NativeImage, type OpenDialogOptions, type WebContents } from 'electron'
import { newDoc } from '../../shared/doc'
import type { CallName, Calls } from '../../shared/ipc'
import type { AppInfo, CaptureRef, Pixels, MenuCan, ReleaseNote, Symbols, ToastData } from '../../shared/types'
import type { Session } from '../capture/session'
import type { Actions, CapturePlatform, CaptureStore, Exporter, Hotkeys, Reader, Recognizer, Secrets, SettingsStore, Shell, Updater, Uploader } from '../contracts'
import { jpegOrientation, orient } from '../output/orientation'
import { MAX_AREA, swapRB } from '../platform/pixels'
import { ensureDir } from '../store/files'
import { parseArgs } from './check'
import type { FullWindow } from './full'
import type { HostChoice } from './host-choice'
import type { Leave } from './leave'
import type { LookService } from './look'
import type { Pins } from './pins'
import type { Toast } from './toast'
import type { Role, WindowKit } from './windows'

export interface IpcDeps {
  kit: WindowKit
  platform: Pick<CapturePlatform, 'clipboardStamp'>
  info(): AppInfo
  news: ReleaseNote[]
  look: LookService
  symbols(): Symbols
  /** Lo que se puede hacer ahora en Completa, para el menú de macOS. */
  menu(can: MenuCan): void
  settings: SettingsStore
  secrets: Secrets
  hotkeys: Hotkeys
  session: Session
  captures: CaptureStore
  exporter: Pick<Exporter, 'copyImage'>
  actions: Actions
  uploader: Uploader
  hostChoice: Pick<HostChoice, 'waiting' | 'answer'>
  recognizer: Recognizer
  reader: Reader
  updater: Updater
  shell: Shell
  full: FullWindow
  pins: Pins
  toast: Toast
  openFull(): void
  quit(): void
  leave: Pick<Leave, 'reply'>
  log(e: unknown): void
}

type Handlers = { [K in CallName]: (from: WebContents, ...args: Parameters<Calls[K]>) => ReturnType<Calls[K]> | Promise<ReturnType<Calls[K]>> }

/** Canales de una sola clase de ventana. El resto lo puede usar cualquier página propia. */
const ONLY: Partial<Record<string, Role>> = { overlay: 'overlay', pin: 'pin', toast: 'toast' }

/** Páginas de Configuración de Windows que la app sabe abrir. */
const SETTINGS_PAGES = new Set(['ms-settings:easeofaccess-keyboard', 'ms-settings:colors', 'ms-settings:startupapps', 'ms-settings:regionlanguage'])

export function externalUrl(raw: string): string {
  if (SETTINGS_PAGES.has(raw)) return raw
  const url = URL.canParse(raw) ? new URL(raw) : null
  if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('Ese enlace no se puede abrir: solo se permiten direcciones web.')
  return url.href
}

export const isInside = (folder: string, path: string): boolean => {
  const rest = relative(folder, path)
  return !isAbsolute(rest) && !/^\.\.([\\/]|$)/.test(rest)
}

export const imagePixels = (img: NativeImage): Pixels => {
  const { width, height } = img.getSize()
  if (width * height > MAX_AREA) throw new Error('La imagen es demasiado grande para editarla.')
  // El portapapeles y los PNG pueden traer transparencia: se conserva
  return { width, height, data: swapRB(new Uint8Array(img.toBitmap()), false) }
}

export function registerIpc(d: IpcDeps): { keep(id: string): void } {
  const pick = async (opts: OpenDialogOptions): Promise<string | null> => {
    const parent = d.full.window()
    const r = parent?.isVisible() ? await dialog.showOpenDialog(parent, opts) : await dialog.showOpenDialog(opts)
    return r.canceled ? null : r.filePaths[0] ?? null
  }
  const add = (base: Pixels, title: string): Promise<CaptureRef> =>
    d.captures.add({ base, doc: newDoc(base.width, base.height), flat: null, meta: { mode: 'region', app: '', title, scaleFactor: 1, region: null } })

  const act = async (what: Parameters<Calls['toast:act']>[0], t: ToastData): Promise<void> => {
    if (what === 'edit') {
      if (t.id) d.shell.openFull({ section: 'editor', captureId: t.id })
    } else if (what === 'elsewhere') {
      // Sin esperarla: elegir lleva un rato, y el resultado llega en su propio aviso
      for (const { id, saved } of t.refused ?? []) void d.actions.runAll(id, ['upload'], undefined, { saved }).catch(d.log)
    } else if (what === 'link') {
      if (t.url) await system.openExternal(externalUrl(t.url))
    } else if (t.path) {
      if (!existsSync(t.path)) throw new Error('El archivo ya no está en esa carpeta.')
      if (what === 'folder') system.showItemInFolder(t.path)
      else {
        const problem = await system.openPath(t.path)
        if (problem) throw new Error(`No se pudo abrir el archivo: ${problem}`)
      }
    }
  }

  /** Lo que tiene abierto cada página: si se cierra o se cae, nadie más lo va a soltar. */
  const held = new Map<number, string[]>()
  const hold = (from: WebContents, id: string): void => {
    let list = held.get(from.id)
    if (!list) {
      held.set(from.id, list = [])
      const drop = (): void => { for (const x of held.get(from.id)?.splice(0) ?? []) d.captures.release(x) }
      from.on('render-process-gone', drop)
      from.on('did-navigate', drop)
      from.once('destroyed', () => { drop(); held.delete(from.id) })
    }
    list.push(id)
    d.captures.hold(id)
  }
  const letGo = (from: WebContents, id: string): void => {
    const list = held.get(from.id) ?? [], i = list.indexOf(id)
    if (i < 0) return
    list.splice(i, 1)
    d.captures.release(id)
  }

  const handlers: Handlers = {
    'app:info': () => d.info(),
    'app:news': () => d.news,
    'app:look': from => { d.kit.looked(from); return d.look.get() },
    'app:symbols': () => d.symbols(),
    'app:menu': (_, can) => d.menu(can),
    'app:open-external': async (from, url) => {
      try { await system.openExternal(externalUrl(url)) } catch (e) {
        // La capa ya se cerró para dejar ver el navegador: no le queda dónde mostrar el problema
        if (d.kit.all('overlay').some(w => w.webContents === from)) d.shell.toast({ id: null, kind: 'error', title: 'No se pudo abrir el enlace', detail: e instanceof Error ? e.message : String(e) })
        throw e
      }
    },
    'app:show-file': async (_, raw) => {
      const path = resolve(raw), { folder } = d.settings.get().output
      // Abrir una ruta de red manda las credenciales de Windows a ese servidor: solo las que eligió la persona
      if (!isAbsolute(raw) || (path.startsWith('\\\\') && !isInside(folder, path) && !d.captures.wrote(path))) throw new Error('Esa ruta no se puede mostrar.')
      if (path === resolve(folder)) {
        // Hasta guardar la primera captura, la carpeta elegida puede no existir
        try { await ensureDir(path) } catch (e) { throw new Error(`No se encontró la carpeta ${path}. Si está en otra unidad, conectala; si no, elegí otra en Configuración.`, { cause: e }) }
      } else if (!existsSync(path)) throw new Error('El archivo ya no está en esa carpeta.')
      system.showItemInFolder(path)
    },
    'app:pick-folder': () => pick({ title: 'Elegir carpeta', defaultPath: d.settings.get().output.folder, properties: ['openDirectory', 'createDirectory'] }),
    'app:open-full': () => d.openFull(),
    'app:quit': () => d.quit(),
    'app:leaving': (from, what) => { if (from === d.full.window()?.webContents) d.leave.reply(what) },
    'app:at-risk': async (_, ids) => {
      await d.captures.flush()
      const late = d.captures.late(), loose = (id: string): boolean => d.captures.loose(id)
      return { loose: ids.filter(loose), uploads: d.actions.uploading().filter(loose), late: late.map(l => l.id), exposed: late.some(l => l.exposed) }
    },
    'clipboard:text': (_, text) => clipboard.writeText(text),
    'clipboard:stamp': () => d.platform.clipboardStamp?.() ?? null,

    'settings:get': () => d.settings.get(),
    'settings:set': (_, patch) => d.settings.set(patch),
    'hotkeys:status': () => d.hotkeys.status(),
    'hotkeys:suspend': (_, on) => d.hotkeys.suspend(on),
    'hotkeys:set': (_, id, accelerator) => d.hotkeys.set(id, accelerator),
    'hotkeys:test': (_, id) => d.hotkeys.test(id),

    'capture:start': (from, req) => d.session.start(req, from === d.full.window()?.webContents ? 'full' : 'hotkey'),
    'overlay:grab-window': (_, session, id) => d.session.grabWindow(session, id),
    'overlay:painted': (from, session) => d.session.painted(from, session),
    'overlay:cancel': (_, session) => d.session.cancelFrom(session),
    'overlay:alive': from => d.session.alive(from),
    'overlay:focus': (from, session) => d.session.focus(from, session),
    'overlay:all-monitors': (_, session, cursor) => d.session.allMonitors(session, cursor),
    'overlay:finish': (_, session, draft, actions) => d.session.finish(session, draft, actions),
    'overlay:restart': (_, session, req) => d.session.restart(session, req),
    'recognize:pixels': (_, px) => d.recognizer.recognize(px, d.settings.get().ocr.language),

    'capture:get': async (from, id) => {
      const full = await d.captures.get(id)
      if (full) hold(from, id)
      return full
    },
    'capture:hold': (from, id) => hold(from, id),
    'capture:close': (from, id) => letGo(from, id),
    'capture:update': (_, id, doc, flat) => d.captures.update(id, doc, flat),
    'capture:open-file': async () => {
      const file = await pick({ title: 'Abrir imagen', properties: ['openFile'], filters: [{ name: 'Imágenes', extensions: ['png', 'jpg', 'jpeg'] }] })
      if (!file) return null
      const data = await readFile(file), img = nativeImage.createFromBuffer(data)
      if (img.isEmpty()) throw new Error('No se pudo leer esa imagen. Probá con un archivo PNG o JPG.')
      // Los teléfonos guardan la foto acostada y anotan cómo girarla; Electron no mira esa nota
      return add(orient(imagePixels(img), jpegOrientation(data)), file.replace(/^.*[\\/]/, ''))
    },
    'capture:from-clipboard': async () => {
      const item = (await clipboard.read()).find(i => i.types.includes('image/png'))
      if (!item) return null
      const blob = await item.getType('image/png')
      const img = nativeImage.createFromBuffer(Buffer.from(await blob.arrayBuffer()))
      return img.isEmpty() ? null : add(imagePixels(img), 'Portapapeles')
    },
    'capture:recognize': (_, id) => d.reader.read(id),
    'capture:run': (_, id, action, elsewhere) => d.actions.run(id, action, elsewhere),

    'history:list': (_, q) => d.captures.list(q),
    'history:tags': () => d.captures.tags(),
    'history:tag': (_, id, tags) => d.captures.tag(id, tags),
    'history:remove': (_, ids) => d.captures.remove(ids),
    'history:clear': () => d.captures.clear(),
    'history:text': (_, id) => d.captures.text(id),

    'share:hosts': () => d.uploader.hosts(),
    'share:set-key': (_, host, key) => {
      if (!d.uploader.hosts().some(h => h.id === host)) throw new Error('Ese servicio ya no está en la lista.')
      return d.secrets.set(host, key.trim())
    },
    'share:has-key': (_, host) => d.secrets.has(host),
    'share:import': async () => {
      const file = await pick({ title: 'Importar un servicio', properties: ['openFile'], filters: [{ name: 'ShareX (.sxcu)', extensions: ['sxcu', 'json'] }] })
      if (!file) return null
      if ((await stat(file)).size > 1 << 20) throw new Error('Ese archivo es demasiado grande para ser un servicio de subida.')
      return d.uploader.importSxcu(await readFile(file, 'utf8'))
    },
    'share:add': (_, id) => d.uploader.add(id),
    'share:waiting': () => d.hostChoice.waiting(),
    'share:answer': (_, ok, count) => d.hostChoice.answer(ok, count),

    'updates:state': () => d.updater.state(),
    'updates:check': () => d.updater.check(true),
    'updates:install': () => d.updater.install(),

    'pin:get': from => d.pins.get(from),
    'pin:close': from => d.pins.close(from),
    'pin:zoom': (from, zoom) => d.pins.zoom(from, zoom),
    'pin:opacity': (from, value) => d.pins.opacity(from, value),
    'pin:copy': async from => {
      const p = d.pins.get(from)
      if (p) await d.exporter.copyImage(p.pixels, p.scaleFactor)
    },
    'pin:drag': (from, on) => d.pins.drag(from, on),
    'pin:menu': from => d.pins.menu(from),

    'toast:get': () => d.toast.current(),
    'toast:close': () => d.toast.close(),
    'toast:fit': (_, height) => d.toast.fit(height),
    'toast:act': async (_, what) => {
      const t = d.toast.current()
      if (!t) return
      try { await act(what, t); d.toast.close() } catch (e) {
        // El aviso es la única ventana a la vista: el problema se cuenta ahí mismo
        d.log(e)
        d.shell.toast({ id: null, kind: 'error', title: 'No se pudo abrir', detail: e instanceof Error ? e.message : String(e) })
      }
    },
    'toast:hold': (_, on) => d.toast.hold(on)
  }

  const register = <K extends CallName>(name: K): void => {
    const only = ONLY[name.split(':')[0]!], handler = handlers[name]
    ipcMain.handle(name, async (e, ...raw: unknown[]) => {
      const role = d.kit.roleOf(e.sender, e.senderFrame)
      if (!role || (only && role !== only)) throw new Error(`Esta ventana no puede usar ${name}.`)
      return handler(e.sender, ...parseArgs(name, raw))
    })
  }
  for (const name of Object.keys(handlers) as CallName[]) register(name)

  return {
    keep(id) {
      const w = d.full.window()
      if (!w) return
      hold(w.webContents, id)
      d.kit.send(w, 'full:keep', id)
    }
  }
}
