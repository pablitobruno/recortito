import { existsSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { BrowserWindow, Menu, app, dialog, globalShortcut, nativeTheme, powerMonitor, screen, shell as system, utilityProcess } from 'electron'
import { defaultSettings } from '../shared/settings'
import type { AppInfo, HotkeyId, ReleaseNote, Symbols } from '../shared/types'
import { REPO } from '../shared/repo'
import { forMac } from '../shared/novedades'
import news from '../shared/novedades.json'
import { version } from '../../package.json'
import { testEnv } from './app/env'
import { createDock } from './app/dock'
import { createFull } from './app/full'
import { createHostChoice } from './app/host-choice'
import { createHotkeys, fakeRegistrar } from './app/hotkeys'
import { registerIpc } from './app/ipc'
import { createKeySwap, type SwapProcess } from './app/key-swap'
import { createLeave } from './app/leave'
import { createLog } from './app/log'
import { createLook } from './app/look'
import { createMacMenu, type MacMenu } from './app/menu'
import { createPins } from './app/pins'
import { registerScheme, serveApp } from './app/protocol'
import { createShell } from './app/shell'
import { createState } from './app/state'
import { readSymbols } from './app/symbols'
import { createToast } from './app/toast'
import { createUpdateNotice } from './app/update-notice'
import { createTray, type TrayActions, type TrayService } from './app/tray'
import { createWindowKit } from './app/windows'
import { createUpdater } from './app-update/updater'
import { countdownPage, createCountdown } from './capture/countdown'
import { createOverlays } from './capture/overlays'
import { createCaptureSession } from './capture/session'
import { createActions } from './output/actions'
import { createExporter } from './output/exporter'
import { createPlatform } from './platform'
import { createReader } from './recognize/reader'
import { createRecognizer, resourcePaths } from './recognize/recognizer'
import { createUploader } from './share/uploader'
import { createCaptures } from './store/captures'
import { createSecrets } from './store/secrets'
import { createSettings } from './store/settings'

const NAME = 'Recortito'
/** El mismo appId de electron-builder.yml: une la ventana con su acceso directo en la barra de tareas. */
const APP_ID = 'app.recortito.desktop'
/** Agregado al iniciar con el sistema: arranca en la bandeja sin abrir nada. */
const HIDDEN = '--hidden'
/** Windows desvanece las ventanas al ocultarlas: medido, 240 ms hasta que la imagen queda limpia. */
const HIDE_MS = 300

// Tiene que calcularse acá: en un archivo partido por el empaquetador apuntaría a otra carpeta
const here = import.meta.dirname
const env = testEnv()
if (env.userData) { mkdirSync(env.userData, { recursive: true }); app.setPath('userData', env.userData) }
// Fuera de la pantalla, Chromium da por tapadas las ventanas y deja de dibujarlas
if (env.offscreen) app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion')
registerScheme()

const log = createLog(join(app.getPath('userData'), 'logs'))
process.on('uncaughtException', log)
process.on('unhandledRejection', log)

/** Raíz con `resources` y `node_modules`: el paquete, o el proyecto aunque se compile en otra carpeta. */
function projectRoot(): string {
  if (app.isPackaged) return app.getAppPath()
  const starts = [app.getAppPath(), here, process.cwd()]
  for (const start of starts) for (let dir = start; ; dir = dirname(dir)) {
    if (existsSync(join(dir, 'resources', 'icons'))) return dir
    if (dirname(dir) === dir) break
  }
  return app.getAppPath()
}

/** Windows puede no tener la carpeta Imágenes: redirigida a un disco que no está, o borrada. */
function picturesFolder(): string {
  for (const name of ['pictures', 'documents'] as const) try { return app.getPath(name) } catch (e) { log(e) }
  return app.getPath('home')
}

async function main(): Promise<void> {
  await app.whenReady()
  app.setName(NAME)
  if (process.platform === 'win32') app.setAppUserModelId(APP_ID)
  const mac = process.platform === 'darwin'
  if (!mac) Menu.setApplicationMenu(null)

  let quitting = false
  const data = app.getPath('userData'), root = projectRoot(), icons = join(root, 'resources', 'icons')
  const devUrl = app.isPackaged ? null : process.env.ELECTRON_RENDERER_URL?.replace(/\/$/, '') ?? null
  const iconFile = join(icons, 'icon.png')

  /** Problemas en segundo plano: quedan en el registro y el usuario se entera. */
  let notify: (message: string) => void = () => {}
  const problem = (message: string): void => { log(message); notify(message) }

  /** Antes de que haya dónde avisar, se juntan. Null desde que se mostraron. */
  let early: string[] | null = []
  const onProblem = (m: string): void => { if (early) { early.push(m); log(m) } else problem(m) }
  const settings = createSettings({
    file: join(data, 'settings.json'), defaults: defaultSettings(process.platform, join(picturesFolder(), NAME)),
    used: () => existsSync(join(data, 'historial', 'historial.db')), onProblem
  })
  const secrets = createSecrets({ file: join(data, 'secrets.json'), onProblem })
  const state = createState({ file: join(data, 'state.json'), log })

  const kit = createWindowKit({
    preload: join(here, '../preload/index.cjs'), icon: existsSync(iconFile) ? iconFile : null, devUrl, offscreen: env.offscreen, quitting: () => quitting
  })
  serveApp(join(here, '../renderer'), { countdown: () => countdownPage(nativeTheme.shouldUseDarkColors) }, devUrl)

  const platform = await createPlatform({
    fake: env.fakeScreen, log,
    // "window:123:0": el número es el identificador de la ventana en el sistema
    own: () => new Map((['pin', 'full'] as const).flatMap(role => kit.all(role).map(w => [w.getMediaSourceId().split(':')[1] ?? '', role] as const)))
  })
  const look = await createLook({ theme: settings.get().ui.theme, kit })
  const full = createFull({ kit, look, state, log, dock: createDock(app.dock), onHide() {
    // Si se cerró mientras grababa un atajo, los atajos no pueden quedar apagados
    hotkeys.suspend(false)
    hostChoice.cancel()
    if (state.get().trayHint || !settings.get().welcomed) return
    state.set({ trayHint: true })
    const lite = hotkeys.status().find(h => h.id === 'lite' && h.state === 'ok')
    const place = mac ? 'el ícono de la barra de menús' : 'el ícono junto al reloj'
    toast.show({ id: null, kind: 'ok', title: `${NAME} sigue abierta`, detail: lite ? `Usá el atajo de captura o ${place}.` : `Está en ${place}.` })
  } })
  const toast = createToast({ kit, look, log, display: () => platform.pointerDisplay() })
  const pins = createPins({ kit, log, display: () => platform.pointerDisplay(), toDip: r => platform.toDip(r), copy: (px, s) => exporter.copyImage(px, s) })
  const shell = createShell({ full, pins, toast, settings })
  notify = detail => shell.toast({ id: null, kind: 'error', title: 'Hubo un problema', detail })

  const paths = { ...resourcePaths(root, process.resourcesPath, app.isPackaged), worker: join(here, 'recognizer.js') }
  const captures = createCaptures({ dir: join(data, 'historial'), settings, onProblem: problem })
  const recognizer = createRecognizer(paths, { log })
  const uploader = createUploader({ settings, secrets, ask: o => shell.ask(o) })
  const hostChoice = createHostChoice({ full, kit, settings, uploader })
  const exporter = createExporter({ store: captures, settings })
  const reader = createReader({ store: captures, recognizer, settings, busy: () => session.active(), log })
  const actions = createActions({ store: captures, settings, exporter, uploader, reader, shell, chooseHost: () => hostChoice.ask(), keep: id => ipc.keep(id) })

  const displays = (): Electron.Display[] => platform.displays()
  const overlays = createOverlays({ kit, displays, log })
  const registrar = env.offscreen ? fakeRegistrar() : globalShortcut
  const session = createCaptureSession({
    platform, overlays, settings, captures, actions, shell, reader: recognizer, log,
    countdown: createCountdown({ kit, dark: () => nativeTheme.shouldUseDarkColors, key: registrar }),
    lastRegion: { get: () => state.get().lastRegion, set: lastRegion => state.set({ lastRegion }) },
    prepare(origin) {
      const back = origin === 'full' ? full.hideForCapture() : null
      // En macOS la protección de contenido no funciona: hay que ocultar lo propio de verdad
      const covered = platform.name === 'darwin' && toast.current() !== null
      if (covered) toast.close()
      if (!back && !covered) return null
      return Promise.resolve(back).then(show => new Promise(done => setTimeout(() => done(show ?? (() => {})), HIDE_MS)))
    },
    async askPermission() {
      const go = await shell.ask({
        title: 'Falta un permiso', message: `macOS no deja que ${NAME} vea la pantalla`,
        detail: `Activá ${NAME} en Configuración del Sistema (en algunas Mac, Ajustes del Sistema), Privacidad y seguridad, Grabación de pantalla. Si no está en la lista, agregala con el botón +. Después salí de la app y volvé a abrirla.`,
        buttons: ['Abrir Configuración', 'Ahora no'], cancel: 1
      })
      if (go === 0) await system.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture')
    }
  })
  const leave = createLeave({ full, kit, pending: () => captures.late().length > 0 || actions.uploading().some(id => captures.loose(id)) })
  /** true = la app se puede cerrar, y sus ventanas ya no se esconden sino que se cierran de verdad. */
  const mayQuit = async (): Promise<boolean> => {
    if (await leave.ask()) quitting = true
    return quitting
  }
  const updater = createUpdater({ settings, busy: () => session.active(), leave: { ask: mayQuit, cancel: () => { quitting = false } }, onState: s => { kit.broadcast('updates:state', s, ['full']); tellUpdate(s) } })
  const tellUpdate = createUpdateNotice({ mode: updater.mode, busy: () => session.active() || (full.window()?.isVisible() ?? false), state, toast })

  const openFull = (): void => {
    // Con la pantalla congelada encima no se vería nada
    session.cancel(false)
    full.open()
  }
  const run: Record<HotkeyId, () => void> = {
    lite: () => void session.start({ intent: 'lite', mode: 'region' }),
    full: openFull,
    directRegion: () => void session.start({ intent: 'direct', mode: 'region' }),
    directWindow: () => void session.start({ intent: 'direct', mode: 'window' }),
    directFullscreen: () => void session.start({ intent: 'direct', mode: 'fullscreen' }),
    lastRegion: () => void session.start({ intent: 'direct', mode: 'last-region' }),
    text: () => void session.start({ intent: 'text', mode: 'region' }),
    color: () => void session.start({ intent: 'color', mode: 'region' })
  }
  let tray: TrayService | null = null
  let menu: MacMenu | null = null
  const swap = process.platform !== 'win32' ? null : createKeySwap({
    // Fuera de la pantalla no se escucha el teclado de verdad
    fork: swaps => env.offscreen ? { on: () => {}, kill: () => true } : utilityProcess.fork(join(here, 'key-hook.js'), [String(process.pid), JSON.stringify(swaps)], { serviceName: 'Atajos de Windows', stdio: 'ignore' }) as SwapProcess,
    onBroken() {
      problem('No se pudieron reemplazar los atajos de Windows. Los demás atajos siguen funcionando.')
      hotkeys.apply()
    },
    log
  })
  const hotkeys = createHotkeys({ settings, registrar, swap, actions: run, log, onStatus(list) {
    kit.broadcast('hotkeys:status', list, ['full'])
    tray?.update(list)
    menu?.keys(list)
  } })

  const quit = (): void => { mayQuit().then(ok => { if (ok) app.quit() }, log) }
  const mode = updater.mode()
  const trayActions: TrayActions = {
    capture: run, openFull, quit, settings: () => { session.cancel(false); full.open({ section: 'settings' }) },
    checkUpdates: mode === 'off' || mode === 'store' ? null : () => { full.open({ section: 'news' }); void updater.check(true) }
  }

  // Sin menú, en macOS tampoco funcionarían copiar y pegar en los campos de texto
  if (mac) menu = createMacMenu(NAME, () => full.window()?.isFocused() ?? false, {
    capture: run, settings: () => { if (!session.active()) trayActions.settings() }, checkUpdates: trayActions.checkUpdates, news: () => full.open({ section: 'news' }),
    website: REPO ? () => void system.openExternal(`https://github.com/${REPO}`) : null,
    command(what, open) {
      // Con la pantalla congelada, las teclas son de esa capa
      if (session.active()) return
      if (!full.window()?.isFocused()) {
        if (!open) return
        full.open()
      }
      full.ready().then(() => { const w = full.window(); if (w) kit.send(w, 'full:command', what) }, log)
    },
    close() {
      const w = BrowserWindow.getFocusedWindow()
      if (w && !kit.all('overlay').includes(w)) w.close()
    },
    edit(what, win) {
      const w = win && BrowserWindow.fromId(win.id)
      if (w && w === full.window()) kit.send(w, 'full:command', what)
      // Un cuadro del sistema, como el de guardar, no es una ventana nuestra
      else Menu.sendActionToFirstResponder(what === 'select-all' ? 'selectAll:' : `${what}:`)
    }
  })

  /** No cambian mientras la app está abierta. */
  let symbols: Symbols | null = null
  const readOnce = (): Symbols => {
    try { return symbols ??= mac ? readSymbols() : {} } catch (e) { log(e); return symbols = {} }
  }

  const info = (): AppInfo => ({
    name: NAME, version, platform: mac ? 'darwin' : 'win32', packaged: app.isPackaged, updateMode: mode, repo: REPO
  })
  const ipc = registerIpc({
    kit, platform, info, news: mac ? forMac(news as ReleaseNote[]) : news as ReleaseNote[], look, symbols: readOnce, menu: can => menu?.can(can), settings, secrets, hotkeys, session, captures, exporter, actions, uploader, hostChoice, recognizer, reader, updater,
    shell, full, pins, toast, openFull, quit, leave, log
  })

  const login = (openAtLogin: boolean): void => {
    // Sin empaquetar registraría electron.exe en el inicio de la computadora de quien desarrolla
    if (!app.isPackaged) return
    // La versión portátil corre desde una carpeta temporal que cambia: lo que se registra es el archivo que abrió la persona
    const path = process.env.PORTABLE_EXECUTABLE_FILE ?? process.execPath
    app.setLoginItemSettings({ openAtLogin, path, args: [HIDDEN] })
    state.set({ loginPath: openAtLogin ? path : null })
  }
  // Se movió el archivo portátil. Si no cambió no se toca, para respetar lo que se haya apagado en el Administrador de tareas
  if (settings.get().ui.launchAtLogin && state.get().loginPath !== (process.env.PORTABLE_EXECUTABLE_FILE ?? process.execPath)) login(true)
  settings.onChange((now, before) => {
    kit.broadcast('settings', now)
    look.setTheme(now.ui.theme)
    if (now.ui.launchAtLogin !== before.ui.launchAtLogin) login(now.ui.launchAtLogin)
    if (JSON.stringify(now.hotkeys) !== JSON.stringify(before.hotkeys) || now.replaceWindows !== before.replaceWindows) hotkeys.apply()
  })
  captures.onChange(() => kit.broadcast('history:changed', null, ['full']))

  const rearrange = (): void => {
    if (session.active()) {
      session.cancel()
      shell.toast({ id: null, kind: 'error', title: 'Cambiaron los monitores', detail: 'La captura se cerró. Volvé a empezar con la pantalla nueva.' })
    }
    overlays.sync()
  }
  screen.on('display-added', rearrange)
  screen.on('display-removed', rearrange)
  // La barra de tareas que se oculta sola también avisa acá, y eso no cambia ninguna capa
  screen.on('display-metrics-changed', (_, __, changed) => { if (changed.some(c => c !== 'workArea')) rearrange() })
  powerMonitor.on('resume', () => { overlays.sync(); swap?.refresh() })
  powerMonitor.on('unlock-screen', () => swap?.refresh())

  app.on('window-all-closed', () => {}) // vive en la bandeja
  app.on('second-instance', openFull)
  app.on('activate', openFull)
  // También llega por Cmd+Q en macOS. Al apagar Windows no hay aviso: ahí no se demora a nadie
  app.on('before-quit', e => {
    if (quitting) return
    e.preventDefault()
    quit()
  })
  let closed = false
  app.on('will-quit', e => {
    if (closed) return
    e.preventDefault()
    hotkeys.stop()
    session.cancel()
    reader.stop()
    recognizer.stop()
    tray?.destroy()
    const late = new Promise<void>(done => setTimeout(done, 5000))
    Promise.race([captures.flush(), late]).catch(log).finally(() => {
      captures.close()
      closed = true
      // Último aviso antes de irse, después del que instala la actualización: ya está todo guardado
      app.once('quit', () => { if (platform.stuck?.()) process.kill(process.pid) })
      // Dentro de este mismo aviso Electron todavía se considera cerrando e ignora otro quit()
      setTimeout(() => app.quit(), 0)
    })
  })

  // Con las ventanas fuera de la pantalla tampoco se agrega un ícono a la bandeja real
  if (!env.offscreen) tray = createTray({ icons, actions: trayActions })
  hotkeys.apply()
  overlays.sync()
  updater.start()
  const first = early
  early = null
  for (const m of first) notify(m)
  if (!settings.get().welcomed) full.open({ section: 'capture' })
  // En macOS el inicio de sesión no acepta argumentos: lo informa el sistema
  else if (!process.argv.includes(HIDDEN) && !(mac && app.getLoginItemSettings().wasOpenedAtLogin)) full.open()

  if (env.any) {
    Object.assign(globalThis, { __app: {
      env, settings, secrets, state, kit, platform, look, full, toast, pins, shell, captures, exporter, uploader, hostChoice, leave, recognizer, reader, actions,
      overlays, session, updater, hotkeys, registrar, run, quit, symbols: readOnce
    } })
  }
}

if (app.requestSingleInstanceLock()) main().catch(e => {
  log(e)
  // Sin ventanas ni bandeja, irse en silencio parecería que no se abrió nunca
  if (!env.offscreen) dialog.showErrorBox(`${NAME} no pudo abrirse`, `Reiniciá la computadora y probá de nuevo. Si sigue pasando, volvé a instalar la app: tus capturas y ajustes se conservan.\n\nEl detalle quedó en ${join(app.getPath('userData'), 'logs', 'recortito.log')}`)
  app.exit(1)
})
else app.quit()
