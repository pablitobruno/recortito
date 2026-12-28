import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, isAbsolute } from 'node:path'
import type { SettingsStore } from '../contracts'
import { DEFAULT_HOST, type DeepPartial, type Settings } from '../../shared/settings'
import type { Format, HotkeyId, UploadHost } from '../../shared/types'
import { cleanHost } from '../share/validate'
import { keepBackup, readTextSync, writeAtomicSync } from './files'

type Raw = Record<string, unknown>
const obj = (v: unknown): Raw => typeof v === 'object' && v !== null && !Array.isArray(v) ? v as Raw : {}

const FORMATS: readonly Format[] = ['png', 'jpg', 'bmp', 'gif', 'tiff', 'pdf']
const DIRECT = ['copy', 'save', 'upload', 'pin', 'edit'] as const
const REDACT = ['solid', 'pixelate', 'blur'] as const
const COLOR = /^#([0-9a-f]{6}|[0-9a-f]{8})$/i
const COLOR_FORMATS = ['hex', 'rgb', 'hsl', 'cmyk'] as const
const THEMES = ['system', 'light', 'dark'] as const

const bool = (v: unknown, or: boolean): boolean => typeof v === 'boolean' ? v : or
const num = (v: unknown, min: number, max: number, or: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : or
const int = (v: unknown, min: number, max: number, or: number): number => Math.round(num(v, min, max, or))
const text = (v: unknown, max: number, or: string, ok: RegExp | null = null): string =>
  typeof v === 'string' && v.length <= max && !/[\u0000-\u001f]/.test(v) && (!ok || ok.test(v)) ? v : or
const pick = <T extends string | number>(v: unknown, all: readonly T[], or: T): T => all.includes(v as T) ? v as T : or

const strings = (v: unknown, max: number, or: string[]): string[] =>
  Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 300))].slice(0, max) : or

const hosts = (v: unknown, or: UploadHost[]): UploadHost[] => {
  if (!Array.isArray(v)) return or
  const seen = new Set<string>()
  return v.map(cleanHost).filter((h): h is UploadHost => h !== null && !seen.has(h.id) && !!seen.add(h.id)).slice(0, 50)
}

/** Arma una configuración completa y válida: lo que falta o no sirve se toma de `or`. Las claves desconocidas se descartan. */
export function sanitize(raw: unknown, or: Settings): Settings {
  const r = obj(raw), hk = obj(r.hotkeys), cap = obj(r.capture), out = obj(r.output), his = obj(r.history)
  const sh = obj(r.share), s3 = obj(sh.s3), ocr = obj(r.ocr), ui = obj(r.ui), up = obj(r.updates), ed = obj(r.editor)
  const hotkey = (id: HotkeyId): string | null => hk[id] === null ? null : text(hk[id], 80, or.hotkeys[id] ?? '', /\S/) || null
  const folder = text(out.folder, 1000, or.output.folder, /\S/)
  return {
    v: 3,
    hotkeys: Object.fromEntries((Object.keys(or.hotkeys) as HotkeyId[]).map(id => [id, hotkey(id)])) as Settings['hotkeys'],
    replaceWindows: bool(r.replaceWindows, or.replaceWindows),
    capture: {
      includeCursor: bool(cap.includeCursor, or.capture.includeCursor),
      delay: pick(cap.delay, [0, 3, 5, 10] as const, or.capture.delay),
      magnifier: bool(cap.magnifier, or.capture.magnifier),
      crosshair: bool(cap.crosshair, or.capture.crosshair),
      colorFormat: pick(cap.colorFormat, COLOR_FORMATS, or.capture.colorFormat)
    },
    direct: Array.isArray(r.direct) ? [...new Set(r.direct.filter((a): a is typeof DIRECT[number] => DIRECT.includes(a)))] : or.direct,
    liteAutoSave: bool(r.liteAutoSave, or.liteAutoSave),
    output: {
      folder: isAbsolute(folder) ? folder : or.output.folder,
      template: text(out.template, 300, or.output.template),
      format: pick(out.format, FORMATS, or.output.format),
      jpgQuality: int(out.jpgQuality, 1, 100, or.output.jpgQuality),
      counter: int(out.counter, 0, 999_999_999, or.output.counter)
    },
    history: {
      enabled: bool(his.enabled, or.history.enabled),
      maxItems: int(his.maxItems, 1, 10_000, or.history.maxItems),
      keepOriginal: bool(his.keepOriginal, or.history.keepOriginal),
      readText: bool(his.readText, or.history.readText)
    },
    share: {
      host: text(sh.host, 80, or.share.host, /^[\w.-]*$/),
      custom: hosts(sh.custom, or.share.custom),
      accepted: strings(sh.accepted, 200, or.share.accepted),
      shorten: bool(sh.shorten, or.share.shorten),
      s3: {
        endpoint: text(s3.endpoint, 500, or.share.s3.endpoint).trim(),
        region: text(s3.region, 60, or.share.s3.region, /^[\w-]*$/),
        bucket: text(s3.bucket, 100, or.share.s3.bucket, /^[\w.-]*$/),
        prefix: text(s3.prefix, 300, or.share.s3.prefix),
        accessKeyId: text(s3.accessKeyId, 200, or.share.s3.accessKeyId).trim(),
        publicBase: text(s3.publicBase, 500, or.share.s3.publicBase).trim(),
        linkDays: int(s3.linkDays, 1, 7, or.share.s3.linkDays)
      }
    },
    ocr: { language: text(ocr.language, 35, or.ocr.language, /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i) },
    ui: { theme: pick(ui.theme, THEMES, or.ui.theme), launchAtLogin: bool(ui.launchAtLogin, or.ui.launchAtLogin), toast: bool(ui.toast, or.ui.toast) },
    updates: { auto: bool(up.auto, or.updates.auto), beta: bool(up.beta, or.updates.beta) },
    editor: {
      color: text(ed.color, 9, or.editor.color, COLOR),
      highlight: text(ed.highlight, 9, or.editor.highlight, COLOR),
      redactColor: text(ed.redactColor, 9, or.editor.redactColor, COLOR),
      width: num(ed.width, 1, 100, or.editor.width),
      fontSize: num(ed.fontSize, 6, 400, or.editor.fontSize),
      redact: pick(ed.redact, REDACT, or.editor.redact)
    },
    welcomed: bool(r.welcomed, or.welcomed)
  }
}

/** Un permiso vale para un servidor: si el destino propio cambia de URL, hay que volver a preguntar. */
function dropStaleConsent(now: Settings, before: Settings): Settings {
  const moved = before.share.custom.filter(h => now.share.custom.find(n => n.id === h.id)?.url !== h.url).map(h => h.id)
  return moved.length === 0 ? now : { ...now, share: { ...now.share, accepted: now.share.accepted.filter(id => !moved.includes(id)) } }
}

/** Cada paso lleva de la versión n a la n+1. */
const migrations: Record<number, (old: Raw) => Raw> = {
  // Antes no venía ninguno marcado. Litterbox se quitó: rechazaba las imágenes
  2: r => {
    const sh = obj(r.share)
    return { ...r, share: {
      ...sh, ...((!sh.host || sh.host === 'litterbox') && { host: DEFAULT_HOST }),
      ...(Array.isArray(sh.accepted) && { accepted: sh.accepted.filter(id => id !== 'litterbox') })
    } }
  }
}
const CURRENT = 3

function migrate(raw: Raw): Raw {
  let r = raw
  for (let v = typeof r.v === 'number' ? r.v : 1; v < CURRENT; v++) r = migrations[v]?.(r) ?? r
  return r
}

export interface SettingsOptions {
  file: string
  defaults: Settings
  /** Ya hay capturas guardadas: si falta el archivo, se perdió; no es la primera vez que se abre la app. */
  used?: () => boolean
  /** El archivo no se pudo leer: quedó una copia .bak y se usan los valores iniciales. */
  onProblem?: (message: string) => void
}

const MAX_ITEMS = 10_000
const RETRY_MS = 2000

export function createSettings({ file, defaults, used = () => false, onProblem = m => console.warn(m) }: SettingsOptions): SettingsStore {
  const withHistory = (h: Partial<Settings['history']>): Settings => ({ ...structuredClone(defaults), history: { ...defaults.history, ...h } })
  let current = structuredClone(defaults)
  const listeners = new Set<(now: Settings, before: Settings) => void>()

  // Perdida la elección de la persona, valen los que no borran nada. Si después cambia otro ajuste, se guardan estos.
  const SAFE = { maxItems: MAX_ITEMS, keepOriginal: true }
  const KEPT = 'Se usan los valores iniciales, salvo dos para no borrar nada: el límite del historial queda en ' + MAX_ITEMS + ' y "Conservar el original" queda activado. Podés cambiarlos en Configuración.'
  const problem = (why: string): void => {
    try {
      keepBackup(file)
      onProblem(`${why} ${KEPT} Hay una copia de la anterior en ${file}.bak.`)
    } catch (e) {
      onProblem(`${why} ${KEPT} No se pudo guardar una copia de la anterior: ${(e as Error).message}`)
    }
  }

  const write = (s: Settings): void => {
    mkdirSync(dirname(file), { recursive: true })
    writeAtomicSync(file, JSON.stringify(s, null, 2))
  }

  function load(source: string | null): void {
    if (source === null) {
      const lost = used()
      current = lost ? withHistory(SAFE) : structuredClone(defaults)
      if (lost) onProblem(`No se encontró la configuración. ${KEPT}`)
      // Desde la primera vez hay archivo: así, si un día falta, se sabe que se perdió
      try { write(current) } catch { /* set() lo explica cuando la persona cambie algo */ }
      return
    }
    try {
      const raw: unknown = JSON.parse(source.replace(/^\uFEFF/, ''))
      if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new Error('no es un objeto')
      // Volver a una versión anterior de la app no debe perder lo que guardó la nueva
      if (Number((raw as Raw).v) > CURRENT) keepBackup(file)
      current = sanitize(migrate(raw as Raw), defaults)
    } catch {
      current = withHistory(SAFE)
      problem('La configuración estaba dañada.')
    }
  }

  const announce = (before: Settings): void => {
    for (const fn of listeners) {
      // Ya está guardado: un oyente que falla no debe hacer creer lo contrario
      try { fn(structuredClone(current), structuredClone(before)) } catch (e) { console.error('Falló un oyente de la configuración', e) }
    }
  }

  /** Mientras no es null, el archivo está pero no se pudo leer: escribir encima borraría los ajustes de la persona. */
  let retry: ReturnType<typeof setInterval> | null = null
  function reread(source: string | null): void {
    const before = current
    load(source)
    clearInterval(retry!)
    retry = null
    announce(before)
  }
  try { load(readTextSync(file)) } catch (e) {
    // Sin saber qué eligió la persona, no se guarda ni se borra nada del historial
    current = withHistory({ ...SAFE, enabled: false })
    retry = setInterval(() => {
      let source: string | null
      try { source = existsSync(file) ? readFileSync(file, 'utf8') : null } catch { return }
      reread(source)
    }, RETRY_MS)
    retry.unref()
    onProblem(`No se pudo leer la configuración. Se vuelve a intentar cada pocos segundos; mientras tanto se usan los valores iniciales y las capturas no se guardan en el historial. (${(e as Error).message})`)
  }

  return {
    get: () => structuredClone(current),
    set(patch: DeepPartial<Settings>) {
      let next: Settings
      try {
        if (retry) reread(readTextSync(file))
        next = dropStaleConsent(sanitize(merge(current, patch), current), current)
        write(next)
      } catch (e) {
        throw new Error(`No se pudieron guardar los ajustes en ${file}. Revisá el espacio libre y los permisos de esa carpeta. (${(e as Error).message})`)
      }
      const before = current
      current = next
      announce(before)
      return structuredClone(next)
    },
    onChange(fn) { listeners.add(fn); return () => { listeners.delete(fn) } }
  }
}

/** Los objetos se combinan; las listas se reemplazan enteras. */
function merge(base: unknown, patch: unknown): unknown {
  if (patch === undefined) return base
  if (typeof base !== 'object' || base === null || Array.isArray(base) || typeof patch !== 'object' || patch === null || Array.isArray(patch)) return patch
  const out: Raw = { ...base as Raw }
  for (const k of Object.keys(patch)) if (Object.hasOwn(base, k)) out[k] = merge((base as Raw)[k], (patch as Raw)[k])
  return out
}
