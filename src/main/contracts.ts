// Interfaces entre los módulos del proceso principal. app/index los conecta; ningún módulo importa a otro directamente.
import type { Display, Rectangle } from 'electron'
import type { Doc, Rect } from '../shared/doc'
import type { DeepPartial, Settings } from '../shared/settings'
import type {
  Action, ActionResult, CaptureDraft, CaptureFull, CaptureRef, CaptureRequest, CursorPatch, Format, HistoryItem, HistoryQuery,
  HotkeyId, HotkeyStatus, Pixels, Recognition, ToastData, UpdateMode, UpdateState, UploadHost, WindowInfo
} from '../shared/types'

/** Ventanas propias que salen en las capturas, por su identificador en el sistema. Las demás están protegidas y no salen. */
export type OwnWindows = () => ReadonlyMap<string, NonNullable<WindowInfo['own']>>

/** Lo único que cambia entre Windows y macOS para capturar. Coordenadas físicas del escritorio virtual. */
export interface CapturePlatform {
  readonly name: 'win32' | 'darwin' | 'fake'
  /** Falta un permiso del sistema (macOS): se debe guiar al usuario. */
  permission(): 'granted' | 'denied' | 'unknown'
  /** Hace que el sistema muestre su propio pedido de permiso y sume la app a su lista. No espera la respuesta. */
  requestPermission?(): void
  physicalBounds(d: Display): Rect
  /** Siempre sin puntero. */
  grabDisplay(d: Display): Promise<Pixels>
  /** Parche con el puntero dibujado, en coordenadas del escritorio virtual. null si está oculto. */
  grabCursor(): Promise<CursorPatch | null>
  /** Ventanas visibles, la de más arriba primero. De las propias, solo las que salen en la foto, marcadas con `own`. */
  listWindows(): Promise<WindowInfo[]>
  /** Contenido de una ventana aunque esté tapada. null si no se puede o sale en negro. */
  grabWindow(id: string): Promise<Pixels | null>
  displays(): Display[]
  /** Monitor donde está el puntero. */
  pointerDisplay(): Display
  /** Ventana que tenía el foco, si es ajena. */
  foregroundWindow(): string | null
  /** Devuelve el foco a la ventana donde trabajaba el usuario, para que pueda pegar enseguida. */
  focusWindow(id: string): void
  /** Número que cambia cada vez que cualquier programa escribe en el portapapeles. No lo lee ni lo toca. */
  clipboardStamp?(): number
  /** true mientras otro programa no contesta un pedido: al salir, Node lo esperaría para siempre. */
  stuck?(): boolean
  /** Rectángulo físico del escritorio virtual a las unidades de Electron. */
  toDip(r: Rect): Rectangle
}

export interface SettingsStore {
  get(): Settings
  set(patch: DeepPartial<Settings>): Settings
  onChange(fn: (now: Settings, before: Settings) => void): () => void
}
export interface Secrets { set(name: string, value: string): Promise<void>; get(name: string): Promise<string | null>; has(name: string): boolean }

/** Capturas abiertas en memoria más las guardadas en el historial. */
export interface CaptureStore {
  add(draft: CaptureDraft): Promise<CaptureRef>
  get(id: string): Promise<CaptureFull | null>
  /** Imagen final, con las anotaciones aplicadas. */
  flat(id: string): Promise<Pixels | null>
  update(id: string, doc: Doc, flat: Pixels | null): Promise<CaptureRef>
  /** Texto reconocido en la imagen de esa versión (`ref.rev`). Se descarta si la imagen cambió mientras se leía: podría contener algo recién tapado. */
  setText(id: string, text: string, rev: number): void
  /** Con deleteUrl es una subida nueva: los enlaces de borrado anteriores se conservan. false = no está en el historial, no quedó en ningún lado. */
  setOutput(id: string, out: { path?: string; url?: string; deleteUrl?: string | null; expiresAt?: number | null }): boolean
  thumb(id: string): string | null
  list(q: HistoryQuery): HistoryItem[]
  tags(): string[]
  tag(id: string, tags: string[]): void
  text(id: string): string
  remove(ids: string[]): void
  /** Vacía el historial. Las que viven solo en memoria siguen. */
  clear(): void
  /** La app guardó una captura en esa ruta. */
  wrote(path: string): boolean
  /** Se llama antes de leer la imagen, y lo que devuelve, cuando esa versión ya se copió, se guardó en un archivo o se subió. */
  delivering(id: string): () => void
  /** Haberla copiado ya no alcanza: otra copia la reemplaza en el portapapeles. */
  undelivered(id: string): void
  /** Se perdería al cerrar: no está en el historial, y su última versión no salió a ningún lado. */
  loose(id: string): boolean
  /** Guardadas, pero con cambios que no se pudieron escribir. `exposed` = el disco todavía muestra algo que se tapó. */
  late(): { id: string; exposed: boolean }[]
  onChange(fn: () => void): () => void
  /** Cada imagen nueva o cambiada. */
  onImage(fn: (ref: CaptureRef) => void): () => void
  /** Alguien la está editando: no se suelta de la memoria ni la saca el límite del historial. Se cuenta: cada hold lleva su release. */
  hold(id: string): void
  /** Al soltar la última, lo tapado queda tapado: sin permiso de conservar el original solo sobrevive la imagen final. */
  release(id: string): void
  /** Espera a que se termine de escribir en disco. Llamar antes de close() al salir. */
  flush(): Promise<void>
  close(): void
}

export interface Exporter {
  encode(px: Pixels, format: Format, opts: { quality: number; dpi: number }): Promise<Buffer>
  /** Nombre final sin pisar archivos existentes. */
  targetPath(ref: CaptureRef, format: Format): Promise<string>
  /** Nombre para subirla, sin extensión: el configurado, sin la ventana ni el programa. */
  uploadName(ref: CaptureRef, size: { width: number; height: number }): string
  save(id: string, path?: string): Promise<string>
  /** El portapapeles de Electron 45 es asíncrono: hay que esperar para saber si se copió. */
  copyImage(px: Pixels, scaleFactor: number): Promise<void>
}

export interface UploadResult { url: string; deleteUrl: string | null; expiresAt: number | null }
export interface Uploader {
  hosts(): UploadHost[]
  upload(hostId: string, file: { name: string; mime: string; data: Buffer }): Promise<UploadResult>
  shorten(url: string): Promise<string>
  /** Lee un .sxcu sin guardar nada. Queda a la espera de `add`; elegir otro lo reemplaza. */
  importSxcu(json: string): UploadHost
  /** Guarda el destino importado con su clave y lo deja elegido. */
  add(hostId: string): Promise<void>
  /** Qué falta para poder usar el destino, o null si está listo. No usa la red. */
  problem(hostId: string): string | null
  /** Pregunta la primera vez. Sin permiso, upload() se niega a enviar. */
  consent(hostId: string): Promise<boolean>
  /** Da el permiso sin preguntar: la página de Compartir ya mostró quién recibe la imagen y cuánto dura. */
  accept(hostId: string): void
}

export interface Recognizer {
  recognize(px: Pixels, language: string): Promise<Recognition>
  /** Motor que se usaría para ese idioma. Tesseract tarda varias veces más. */
  engine(language: string): Promise<'windows' | 'tesseract'>
  /** Adelanta el arranque del lector cuando se sabe que va a hacer falta. */
  warm(): void
  stop(): void
}

/** Lee capturas del historial y deja el texto donde lo encuentra la búsqueda. */
export interface Reader {
  read(id: string): Promise<Recognition>
  stop(): void
}

export interface Hotkeys {
  apply(): HotkeyStatus[]
  status(): HotkeyStatus[]
  set(id: HotkeyId, accelerator: string | null): HotkeyStatus
  suspend(on: boolean): void
  test(id: HotkeyId | null): Promise<boolean>
}

export interface Updater { mode(): UpdateMode; state(): UpdateState; check(manual: boolean): Promise<UpdateState>; install(): void; start(): void }

export interface Actions {
  /** Las que tienen una subida sin terminar, o esperando que se elija un servicio. */
  uploading(): string[]
  /** Una acción, sin avisos: quien la pide muestra el resultado en su propia ventana. */
  run(id: string, action: Action, elsewhere?: boolean): Promise<ActionResult>
  /**
   * Varias en orden, con un solo aviso que las resume. `note`: algo de la captura que hay que contar ahí.
   * `elsewhere`: es otro intento de una subida que falló, y primero deja elegir a dónde.
   */
  runAll(id: string, actions: Action[], note?: string, elsewhere?: { saved: boolean }): Promise<ActionResult[]>
}

export interface CaptureSession {
  /** Congela la pantalla y muestra las capas. Ignora la llamada si ya hay una sesión abierta. */
  start(req: CaptureRequest): Promise<void>
  active(): boolean
}

export interface Shell {
  openFull(go?: { section: import('../shared/types').FullSection; captureId?: string }): void
  toast(data: ToastData): void
  pin(px: Pixels, scaleFactor: number, at?: Rect): void
  /** Cuadro de aviso del sistema con botones; devuelve el índice elegido. */
  ask(opts: { title: string; message: string; detail?: string; buttons: string[]; cancel: number }): Promise<number>
}
