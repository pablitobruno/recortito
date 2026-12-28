import type { Doc, Pt, Rect } from './doc'

/** RGBA sin espacios entre filas, de arriba hacia abajo, siempre opaco salvo forma libre. */
export interface Pixels { width: number; height: number; data: Uint8Array }

export type CaptureMode = 'region' | 'freehand' | 'window' | 'monitor' | 'fullscreen' | 'last-region'
/** lite: abre la barra. direct: elige y ejecuta las acciones automáticas sin mostrar interfaz. */
export type Intent = 'lite' | 'direct' | 'text' | 'color'

export interface CaptureRequest { intent: Intent; mode: CaptureMode; delay?: number }

/** Coordenadas físicas del escritorio virtual. hwnd es texto porque puede superar 2^53. */
export interface WindowInfo {
  id: string; title: string; app: string; bounds: Rect; z: number
  /** La ventana de la que depende, como un diálogo de la suya. Si no depende de ninguna, ella misma. */
  root: string
  /** Menú emergente del sistema. */
  menu?: boolean
  /** Es de Recortito: tapa a las demás, pero no se puede elegir. */
  own?: 'pin' | 'full'
}

/** Recorte de pantalla con el puntero ya dibujado: pegarlo encima = incluir el cursor. */
export interface CursorPatch extends Pixels { x: number; y: number }

export interface OverlayBegin {
  session: string
  displayId: number
  /** Rectángulo físico del monitor dentro del escritorio virtual. */
  bounds: Rect
  scaleFactor: number
  frame: Pixels
  /** Relativo a este monitor. */
  cursor: CursorPatch | null
  includeCursor: boolean
  /** Relativas a este monitor, la de más arriba primero. Una ventana puede salirse del monitor: `bounds` llega sin recortar. */
  windows: WindowInfo[]
  /** Solo un monitor muestra la barra: el que tiene el puntero o, con la última región ya elegida, el de ella. */
  active: boolean
  intent: Intent
  mode: CaptureMode
  /** Última región, relativa a este monitor, si cae en él. */
  lastRegion: Rect | null
  monitors: number
}

export interface CaptureMeta {
  mode: CaptureMode
  app: string
  title: string
  scaleFactor: number
  /** Región física elegida en el escritorio virtual; alimenta "última región". */
  region: Rect | null
}

/** Captura nueva que un renderer entrega al proceso principal. */
export interface CaptureDraft { base: Pixels; doc: Doc; /** null = igual que base */ flat: Pixels | null; meta: CaptureMeta }

export interface CaptureRef {
  id: string
  /** Medidas de la imagen final, ya recortada y girada; las de la original están en `base`. */
  width: number; height: number
  createdAt: number; meta: CaptureMeta
  /** Cambia con cada edición guardada. Solo vale mientras la app está abierta. */
  rev: number
  /** Está en el historial. Si no, vive solo en memoria y se pierde al cerrarla. */
  stored: boolean
  /** Está en el historial, pero sus últimos cambios no se pudieron escribir en el disco. */
  late?: boolean
}
export interface CaptureFull extends CaptureRef { base: Pixels; doc: Doc; /** Esta versión ya se copió, se guardó en un archivo o se subió. */ delivered: boolean }

export type Format = 'png' | 'jpg' | 'bmp' | 'gif' | 'tiff' | 'pdf'
export type Action = 'copy' | 'save' | 'save-as' | 'upload' | 'pin' | 'edit' | 'text'
/** deleteUrl: solo si no quedó guardado en el historial y hay que mostrarlo ahora. */
export interface ActionResult { action: Action; ok: boolean; path?: string; url?: string; deleteUrl?: string; message?: string; cancelled?: boolean; /** El servicio no la recibió: se puede probar con otro. */ refused?: boolean }

export interface HistoryItem {
  id: string; createdAt: number; width: number; height: number
  app: string; title: string; mode: CaptureMode
  tags: string[]; path: string | null; url: string | null
  /** Enlaces para borrar cada subida, la última primero. */
  removals: { url: string; deleteUrl: string }[]
  /** Milisegundos desde 1970, como `Date.now()`. null = no vence o no se sabe. */
  expiresAt: number | null
  /** data:image/jpeg */
  thumb: string
  hasText: boolean
}
export interface HistoryQuery { text?: string; tag?: string; before?: number; limit?: number }

export interface CodeHit { format: string; text: string; points: Pt[] }
export interface TextLine { text: string; box: Rect }
/** engine 'none': el texto no se pudo leer, pero los códigos encontrados valen. */
export interface Recognition { text: string; lines: TextLine[]; codes: CodeHit[]; engine: 'windows' | 'tesseract' | 'none' }

export interface HotkeyStatus { id: HotkeyId; accelerator: string | null; state: 'ok' | 'taken' | 'invalid' | 'duplicate' | 'off' }
export type HotkeyId = 'lite' | 'full' | 'directRegion' | 'directWindow' | 'directFullscreen' | 'lastRegion' | 'text' | 'color'

/** Destino de subida descrito como datos, compatible en lo básico con .sxcu */
export interface UploadHost {
  id: string; name: string; builtin: boolean
  method: 'POST' | 'PUT'; url: string
  params?: Record<string, string>; headers?: Record<string, string>
  body: 'multipart' | 'binary'
  args?: Record<string, string>; fileField?: string
  /** Plantillas de respuesta: {response}, {json:ruta}, {regex:patrón|grupo}, {header:nombre} */
  urlTemplate: string; deleteTemplate?: string; errorTemplate?: string
  maxBytes?: number
  /** Segundos de vida del enlace. null = sin vencimiento conocido. */
  expires?: number | null
  /** Clave que escribe el usuario; se guarda cifrada y se inserta con {key}. */
  needsKey?: boolean
  /** Aviso que se muestra antes del primer uso. */
  notice: string
}

export interface Look {
  platform: 'win32' | 'darwin'
  theme: 'light' | 'dark'
  /** system: Mica o acrílico; solid: sin transparencia; vibrancy: macOS anterior; glass: Liquid Glass, solo si el paquete trae el módulo nativo */
  material: 'system' | 'solid' | 'glass' | 'vibrancy'
  /** `on` se lee sobre `fill`, y `text` sobre el fondo del tema: ambos con contraste de 4,5 o más. */
  accent: { fill: string; text: string; on: string }
  reduceTransparency: boolean
}

/** Íconos del sistema por función: imagen PNG y medidas respecto del lado de un ícono común. Vacío en Windows. */
export type Symbols = Record<string, { w: number; h: number; url: string }>
/** Lo que se elige en el menú de macOS y hace la ventana Completa. */
export type FullCommand = 'new' | 'open' | 'save' | 'save-as' | 'undo' | 'redo' | 'select-all' | 'find' | 'sidebar'
/** Qué puede hacer ahora la ventana Completa, para atenuar lo demás en el menú de macOS. */
export interface MenuCan { save: boolean; undo: boolean; redo: boolean }

export type UpdateMode = 'auto' | 'notify' | 'store' | 'off'
export type UpdateState =
  | { s: 'idle' } | { s: 'checking' } | { s: 'none'; at: number }
  | { s: 'available'; version: string } | { s: 'downloading'; version: string; percent: number }
  | { s: 'ready'; version: string } | { s: 'error'; message: string }

export interface AppInfo { name: string; version: string; platform: 'win32' | 'darwin'; packaged: boolean; updateMode: UpdateMode; repo: string | null }
export interface ReleaseNote { version: string; fecha: string | null; secciones: { titulo: string; items: string[] }[] }

/** zoom 1 = un píxel de la imagen por píxel de la pantalla. */
export interface PinState { zoom: number; opacity: number }

/** checking: revisando y guardando; asking: preguntándole a la persona; go: se puede cerrar; stay: prefirió quedarse. */
export type Leaving = 'checking' | 'asking' | 'go' | 'stay'
export type FullSection = 'capture' | 'editor' | 'history' | 'share' | 'news' | 'settings'
/** Lo que se perdería al cerrar la app, según main. */
export interface AtRisk {
  /** De las que pregunta la página, las que no están en el historial ni salieron a otro lado. */
  loose: string[]
  /** Lo mismo, con una subida sin terminar. */
  uploads: string[]
  /** Están en el historial, pero sus últimos cambios no se pudieron escribir. */
  late: string[]
  /** Alguna de esas muestra en el disco algo que se tapó. */
  exposed: boolean
}
/** Subidas que esperaron juntas a que se eligiera un servicio: van de a una y terminan en un solo aviso. */
export interface Together {
  size: number; links: string[]; removals: string[]
  /** Por qué fallaron las que fallaron. */
  failed: string[]
  refused: Refused[]
  /** Fallaron, o se cancelaron y no están en el historial. */
  missed: number
  /** De esas, las que quedaron en el editor porque no están en ningún otro lado. */
  kept: number
  last: Promise<void>
}
export interface ToastData { id: string | null; kind: 'ok' | 'error' | 'progress'; title: string; detail?: string; thumb?: string; url?: string; path?: string; deleteUrl?: string; /** Las que el servicio no recibió: se ofrece elegir otro. */ refused?: Refused[] }
/** `saved`: ya quedó en un archivo. */
export interface Refused { id: string; saved: boolean }
