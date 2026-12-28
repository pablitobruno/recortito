import { app, shell } from 'electron'
import type { AppUpdater } from 'electron-updater'
import type { SettingsStore, Updater } from '../contracts'
import { REPO } from '../../shared/repo'
import type { UpdateMode, UpdateState } from '../../shared/types'

/** Pasar a true recién con la app firmada y notarizada: sin eso macOS no permite actualizar sola. */
const MAC_DEVELOPER_ID = false
const FIRST_CHECK_MS = 30_000
const EVERY_MS = 6 * 3_600_000
/** Todavía no hay nada publicado, o el borrador no se publicó: para el usuario es "no hay novedades". */
const NOTHING_YET = ['ERR_UPDATER_CHANNEL_FILE_NOT_FOUND', 'ERR_UPDATER_NO_PUBLISHED_VERSIONS', 'ERR_XML_MISSED_ELEMENT']

export interface UpdaterOptions {
  settings: SettingsStore
  /** true mientras hay una captura abierta: nunca se instala en ese momento. */
  busy: () => boolean
  /** Antes de instalar, que cierra la app: ask pregunta si se perdería algo; cancel avisa que al final no se cierra. */
  leave?: { ask(): Promise<boolean>; cancel(): void }
  onState?: (s: UpdateState) => void
  repo?: string | null
  /** Solo para pruebas. */
  load?: () => Promise<AppUpdater>
  mode?: UpdateMode
  openExternal?: (url: string) => Promise<void>
}

export function detectMode(repo: string | null): UpdateMode {
  if (!app.isPackaged) return 'off'
  if (process.windowsStore) return 'store'
  if (!repo || !/^[\w.-]+\/[\w.-]+$/.test(repo)) return 'off'
  // La versión portátil no se puede reemplazar a sí misma, y descargaría el instalador
  if (process.env.PORTABLE_EXECUTABLE_FILE) return 'notify'
  if (process.platform === 'darwin' && !MAC_DEVELOPER_ID) return 'notify'
  return 'auto'
}

const loadUpdater = async (): Promise<AppUpdater> => (await import('electron-updater')).default.autoUpdater

const isNetwork = (e: Error): boolean => /net::ERR_|ENOTFOUND|ECONN|ETIMEDOUT|EAI_AGAIN|socket hang up/i.test(e.message)

export function createUpdater({ settings, busy, leave, onState, repo = REPO, load = loadUpdater, mode: forced, openExternal = u => shell.openExternal(u) }: UpdaterOptions): Updater {
  const mode = forced ?? detectMode(repo)
  const active = mode === 'auto' || mode === 'notify'
  let state: UpdateState = { s: 'idle' }
  let updater: Promise<AppUpdater> | null = null
  let running: Promise<UpdateState> | null = null
  let downloading: Promise<unknown> | null = null
  let started = false
  let installing = false
  let asking = false
  let installWhenFree: NodeJS.Timeout | null = null

  const set = (s: UpdateState): UpdateState => { state = s; onState?.(s); return s }

  function get(): Promise<AppUpdater> {
    updater ??= load().then(u => {
      const [owner, name] = repo!.split('/') as [string, string]
      u.setFeedURL({ provider: 'github', owner, repo: name })
      // Los avisos de cada paso los da esta app; el registro propio repite direcciones y rutas
      u.logger = null
      // electron-updater manda un identificador fijo por instalación en cada consulta: se reemplaza por vacío
      u.requestHeaders = { 'x-user-staging-id': '' }
      u.allowDowngrade = false
      u.disableWebInstaller = true
      u.on('download-progress', p => {
        if (state.s === 'downloading') set({ ...state, percent: Math.min(100, Math.round(p.percent)) })
      })
      u.on('update-downloaded', i => { set({ s: 'ready', version: i.version }) })
      // Sin oyente, un error emitido tumbaría la app. Cada operación lo recibe por su promesa.
      u.on('error', e => {
        console.warn(`Actualización: ${(e as Error & { code?: string }).code ?? e.name}`)
        // El instalador es el único paso que avisa solo por acá
        if (installing) { installing = false; leave?.cancel(); set({ s: 'error', message: explain(e) }) }
      })
      return u
    })
    updater.catch(() => { updater = null })
    return updater
  }

  function explain(e: Error): string {
    return isNetwork(e) ? 'No se pudo buscar la actualización. Revisá tu conexión y probá de nuevo.'
      : 'No se pudo completar la actualización. Probá más tarde o descargá la versión nueva desde la página del proyecto.'
  }

  async function download(u: AppUpdater, version: string, manual: boolean): Promise<void> {
    if (downloading) return
    set({ s: 'downloading', version, percent: 0 })
    downloading = u.downloadUpdate()
    try { await downloading } catch (e) {
      // En segundo plano no se molesta: queda disponible y se reintenta en la próxima revisión
      set(manual ? { s: 'error', message: explain(e as Error) } : { s: 'available', version })
    } finally { downloading = null }
  }

  async function check(manual: boolean): Promise<UpdateState> {
    if (!active) return state
    if (state.s === 'downloading' || state.s === 'ready') return state
    if (running) return running
    running = (async () => {
      const before = state
      set({ s: 'checking' })
      try {
        const u = await get(), { auto, beta } = settings.get().updates
        // No usar u.channel: habilita volver a versiones anteriores
        u.allowPrerelease = beta
        // La descarga la pide este módulo para poder informar sus fallos
        u.autoDownload = false
        u.autoInstallOnAppQuit = mode === 'auto'
        const r = await u.checkForUpdates()
        if (!r?.isUpdateAvailable) return set({ s: 'none', at: Date.now() })
        const version = r.updateInfo.version
        set({ s: 'available', version })
        if (mode === 'auto' && auto) void download(u, version, false)
        return state
      } catch (e) {
        const err = e as Error & { code?: string }
        const nothing = NOTHING_YET.includes(err.code ?? '') || (err.code === 'ERR_UPDATER_LATEST_VERSION_NOT_FOUND' && !isNetwork(err))
        if (nothing) return set({ s: 'none', at: Date.now() })
        return set(manual ? { s: 'error', message: explain(err) } : before)
      }
    })()
    try { return await running } finally { running = null }
  }

  async function installNow(): Promise<void> {
    const u = await get()
    if (leave) {
      if (asking) return
      asking = true
      try { if (!await leave.ask()) return } finally { asking = false }
    }
    // Pudo empezar una captura mientras tanto
    if (busy()) { leave?.cancel(); install(); return }
    // Sin asistente y volviendo a abrir la app al terminar
    installing = true
    u.quitAndInstall(true, true)
  }

  function install(): void {
    if (!active) return
    if (mode === 'notify') {
      // "latest" no incluye las versiones de prueba
      openExternal(`https://github.com/${repo}/releases/${state.s === 'available' ? `tag/v${state.version}` : 'latest'}`).catch(() => set({ s: 'error', message: `No se pudo abrir el navegador. Entrá a github.com/${repo}/releases` }))
      return
    }
    if (state.s === 'available') {
      const { version } = state
      get().then(u => download(u, version, true)).catch((e: Error) => set({ s: 'error', message: explain(e) }))
      return
    }
    if (state.s !== 'ready' || installWhenFree) return
    if (!busy()) { installNow().catch((e: Error) => set({ s: 'error', message: explain(e) })); return }
    installWhenFree = setInterval(() => {
      if (busy()) return
      clearInterval(installWhenFree!)
      installWhenFree = null
      install()
    }, 1000)
  }

  return {
    mode: () => mode,
    state: () => state,
    check,
    install,
    start() {
      if (!active || started) return
      started = true
      const tick = (): void => { if (settings.get().updates.auto) void check(false) }
      setTimeout(tick, FIRST_CHECK_MS).unref()
      setInterval(tick, EVERY_MS).unref()
      let beta = settings.get().updates.beta
      // Al activar las versiones beta se busca enseguida, sin esperar seis horas
      settings.onChange(now => {
        if (now.updates.beta === beta) return
        beta = now.updates.beta
        tick()
      })
    }
  }
}
