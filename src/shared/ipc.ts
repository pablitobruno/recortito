import type { Doc } from './doc'
import type { DeepPartial, Settings } from './settings'
import type {
  Action, ActionResult, AppInfo, CaptureDraft, CaptureFull, CaptureRef, CaptureRequest, FullCommand, FullSection, MenuCan, HistoryItem,
  HistoryQuery, HotkeyId, HotkeyStatus, Leaving, AtRisk, Look, OverlayBegin, PinState, Pixels, Recognition, ReleaseNote, Symbols, ToastData, UpdateState, UploadHost
} from './types'

/** Llamadas de un renderer al proceso principal. Todas devuelven una promesa. */
export interface Calls {
  'app:info': () => AppInfo
  'app:news': () => ReleaseNote[]
  'app:look': () => Look
  /** Íconos del sistema, solo en macOS. */
  'app:symbols': () => Symbols
  'app:menu': (can: MenuCan) => void
  /** Solo http/https y ms-settings conocidos; el resto se rechaza. */
  'app:open-external': (url: string) => void
  'app:show-file': (path: string) => void
  'app:pick-folder': () => string | null
  /** Abre Completa. Una captura en curso se cierra sin entregar nada. */
  'app:open-full': () => void
  /** Pide salir. Si se perderían cambios, antes se pregunta. */
  'app:quit': () => void
  /** Respuesta de Completa a `full:leave`. Mientras contesta 'checking' o 'asking', la app espera. */
  'app:leaving': (what: Leaving) => void
  /** Vuelve a intentar lo que no se pudo guardar y dice qué se perdería. `ids` son la abierta y las que esperan para abrirse. */
  'app:at-risk': (ids: string[]) => AtRisk
  'clipboard:text': (text: string) => void
  /** Cambia con cada copia, de cualquier programa. null = el sistema no lo dice. */
  'clipboard:stamp': () => number | null

  'settings:get': () => Settings
  'settings:set': (patch: DeepPartial<Settings>) => Settings
  'hotkeys:status': () => HotkeyStatus[]
  /** Suspende los atajos mientras el usuario graba uno nuevo. */
  'hotkeys:suspend': (on: boolean) => void
  /** Devuelve el estado resultante; no guarda si no se pudo registrar. */
  'hotkeys:set': (id: HotkeyId, accelerator: string | null) => HotkeyStatus
  /** Espera hasta 10 s a que llegue ese atajo de verdad. */
  'hotkeys:test': (id: HotkeyId | null) => boolean

  'capture:start': (req: CaptureRequest) => void
  /** Vuelve a capturar una ventana aunque esté tapada; null si no se pudo. */
  'overlay:grab-window': (session: string, windowId: string) => Pixels | null
  /** La imagen congelada ya está pintada: main puede mostrar la ventana. */
  'overlay:painted': (session: string) => void
  'overlay:cancel': (session: string) => void
  /** La página usó un Esc: main no lo cuenta para la salida de emergencia. */
  'overlay:alive': () => void
  /** Esta capa pasó a editar: el teclado tiene que llegarle a ella. */
  'overlay:focus': (session: string) => void
  /** Captura de todos los monitores, compuesta por main con las imágenes congeladas. */
  'overlay:all-monitors': (session: string, cursor: boolean) => Pixels
  /** Registra la captura, cierra las capas y ejecuta las acciones en orden. */
  'overlay:finish': (session: string, draft: CaptureDraft, actions: Action[]) => ActionResult[]
  /** Reinicia la sesión con otro retardo o modo. */
  'overlay:restart': (session: string, req: CaptureRequest) => void
  /** Reconoce píxeles sueltos sin guardarlos. */
  'recognize:pixels': (px: Pixels) => Recognition

  /** Abre la captura para editarla. Queda retenida hasta `capture:close`. */
  'capture:get': (id: string) => CaptureFull | null
  /** La retiene sin traerla, para abrirla más tarde. También se suelta con `capture:close`. */
  'capture:hold': (id: string) => void
  'capture:close': (id: string) => void
  'capture:update': (id: string, doc: Doc, flat: Pixels | null) => CaptureRef
  /** Abre un archivo de imagen o lo que haya en el portapapeles como captura nueva. */
  'capture:open-file': () => CaptureRef | null
  'capture:from-clipboard': () => CaptureRef | null
  'capture:recognize': (id: string) => Recognition
  /** `elsewhere`: al subir, primero deja elegir otro servicio. */
  'capture:run': (id: string, action: Action, elsewhere?: boolean) => ActionResult

  'history:list': (q: HistoryQuery) => HistoryItem[]
  'history:tags': () => string[]
  'history:tag': (id: string, tags: string[]) => void
  'history:remove': (ids: string[]) => void
  'history:clear': () => void
  'history:text': (id: string) => string

  'share:hosts': () => UploadHost[]
  /** Guarda la clave cifrada; cadena vacía = borrar. Nunca se puede leer de vuelta. */
  'share:set-key': (hostId: string, key: string) => void
  'share:has-key': (hostId: string) => boolean
  /** Elige un .sxcu y lo devuelve sin guardar, para que el usuario confirme el destino. */
  'share:import': () => UploadHost | null
  /** Agrega el recién importado, con la clave que traía, y lo deja como destino. */
  'share:add': (hostId: string) => void
  /** Cuántas subidas esperan a que se elija un servicio. */
  'share:waiting': () => number
  /** true = subirlas al servicio elegido, con permiso para ese servicio; false = cancelarlas. `count` son las que se mostraban. Devuelve cuántas quedan. */
  'share:answer': (ok: boolean, count: number) => number

  'updates:state': () => UpdateState
  'updates:check': () => UpdateState
  'updates:install': () => void

  'pin:get': () => { pixels: Pixels; scaleFactor: number } & PinState | null
  'pin:close': () => void
  /** Zoom final, no un multiplicador: 1 = tamaño original. */
  'pin:zoom': (zoom: number) => void
  'pin:opacity': (value: number) => void
  'pin:copy': () => void
  /** La ventana sigue al puntero hasta que se suelta. */
  'pin:drag': (on: boolean) => void
  /** Menú del sistema: entra entero aunque la captura sea chica. */
  'pin:menu': () => void

  'toast:get': () => ToastData | null
  'toast:close': () => void
  /** Alto que necesita el aviso: recién ahí main lo muestra. */
  'toast:fit': (height: number) => void
  'toast:act': (what: 'open' | 'folder' | 'link' | 'edit' | 'elsewhere') => void
  /** Mantiene abierto el aviso mientras el puntero está encima. */
  'toast:hold': (on: boolean) => void
}

/** Avisos del proceso principal a los renderers. */
export interface Events {
  'look': Look
  'settings': Settings
  'overlay:begin': OverlayBegin
  /** Limpiar la imagen antes de ocultar la capa. */
  'overlay:end': { session: string }
  'full:go': { section: FullSection; captureId?: string }
  'full:active': boolean
  'full:command': FullCommand
  'full:fullscreen': boolean
  /** La app se está por cerrar: ¿se perdería algo? */
  'full:leave': null
  /** Una captura quedó sin destino y solo está en memoria: espera en el editor. Ya viene retenida. */
  'full:keep': string
  'share:waiting': number
  'history:changed': null
  'updates:state': UpdateState
  'hotkeys:status': HotkeyStatus[]
  'toast:data': ToastData
  'pin:state': PinState
}

export type CallName = keyof Calls
export type EventName = keyof Events
export interface Bridge {
  call<K extends CallName>(name: K, ...args: Parameters<Calls[K]>): Promise<ReturnType<Calls[K]>>
  on<K extends EventName>(name: K, fn: (data: Events[K]) => void): () => void
}
