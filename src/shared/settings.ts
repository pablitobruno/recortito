import type { Action, Format, HotkeyId, UploadHost } from './types'

export type ColorFormat = 'hex' | 'rgb' | 'hsl' | 'cmyk'

export interface Settings {
  v: 3
  hotkeys: Record<HotkeyId, string | null>
  /** Windows: quedarse con Impr Pant, Win+Mayús+S y las demás de windows-keys.ts mientras la app está abierta. */
  replaceWindows: boolean
  capture: { includeCursor: boolean; delay: 0 | 3 | 5 | 10; magnifier: boolean; crosshair: boolean; /** Cómo se copia un color. */ colorFormat: ColorFormat }
  /** Acciones automáticas de las capturas directas, en orden. */
  direct: Extract<Action, 'copy' | 'save' | 'upload' | 'pin' | 'edit'>[]
  /** En Lite, guardar también en disco cada vez que se copia. */
  liteAutoSave: boolean
  output: { folder: string; template: string; format: Format; jpgQuality: number; counter: number }
  history: { enabled: boolean; maxItems: number; keepOriginal: boolean; readText: boolean }
  /** host: el servicio elegido, o vacío si todavía no se eligió ninguno. */
  share: { host: string; custom: UploadHost[]; accepted: string[]; shorten: boolean
    s3: { endpoint: string; region: string; bucket: string; prefix: string; accessKeyId: string; publicBase: string; linkDays: number } }
  ocr: { language: string }
  ui: { theme: 'system' | 'light' | 'dark'; launchAtLogin: boolean; toast: boolean }
  updates: { auto: boolean; beta: boolean }
  /** Último estilo usado. El resaltador y el tapado sólido recuerdan su propio color. */
  editor: { color: string; highlight: string; redactColor: string; width: number; fontSize: number; redact: 'solid' | 'pixelate' | 'blur' }
  welcomed: boolean
}

export const defaultHotkeys = (platform: string): Settings['hotkeys'] => platform === 'darwin'
  ? { lite: 'Command+Shift+1', full: 'Command+Shift+2', directRegion: null, directWindow: null, directFullscreen: null, lastRegion: null, text: null, color: null }
  // Teclas seguidas, de lo más simple a lo más completo. Con Win porque los programas casi no la usan; Ctrl+Mayús+número choca con Excel, Claude y otros.
  // Impr Pant no: Windows la reserva para Recortes
  : { lite: 'Super+Alt+X', full: 'Super+Alt+C', directRegion: 'Super+Alt+Z', directWindow: null, directFullscreen: 'Super+Alt+V', lastRegion: null, text: null, color: null }

/** Viene marcado de fábrica. La primera vez igual se muestra y se puede elegir otro. */
export const DEFAULT_HOST = 'tmpfiles'

export const defaultSettings = (platform: string, picturesDir: string): Settings => ({
  v: 3,
  hotkeys: defaultHotkeys(platform),
  replaceWindows: false,
  capture: { includeCursor: false, delay: 0, magnifier: true, crosshair: false, colorFormat: 'hex' },
  direct: ['copy', 'save'],
  liteAutoSave: false,
  output: { folder: picturesDir, template: 'Captura {fecha} {hora}', format: 'png', jpgQuality: 92, counter: 1 },
  // keepOriginal=false: si se ocultó algo, el historial guarda solo la imagen ya aplanada.
  history: { enabled: true, maxItems: 500, keepOriginal: false, readText: true },
  share: { host: DEFAULT_HOST, custom: [], accepted: [], shorten: false,
    s3: { endpoint: '', region: 'auto', bucket: '', prefix: '', accessKeyId: '', publicBase: '', linkDays: 7 } },
  ocr: { language: 'es' },
  ui: { theme: 'system', launchAtLogin: false, toast: true },
  updates: { auto: true, beta: false },
  editor: { color: '#e81123', highlight: '#ffe500', redactColor: '#1b1b1b', width: 4, fontSize: 20, redact: 'solid' },
  welcomed: false
})

export type DeepPartial<T> = T extends readonly unknown[] ? T : T extends object ? { [K in keyof T]?: DeepPartial<T[K]> } : T
