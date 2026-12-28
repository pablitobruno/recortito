import type { ReleaseNote } from './types'

const VERSION = /^##\s+\[?(\d+\.\d+\.\d+(?:-[\w.]+)?)\]?(?:\([^)]*\))?\s*(?:\((\d{4}-\d{2}-\d{2})\))?/
const COMMIT = /\s*\(\[[0-9a-f]{7,40}\]\([^)]*\)\)/g
const ISSUE = /\s*\(\[#\d+\]\([^)]*\)\)/g

/** Texto plano: la pantalla de novedades no interpreta Markdown. */
const plain = (s: string): string => s
  .replace(COMMIT, '').replace(ISSUE, '')
  .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
  .replace(/\*\*(.+?)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1')
  .trim()

/** Lee el CHANGELOG.md que escribe release-please. Ignora todo lo que no sea versión, sección o ítem. */
export function parseChangelog(md: string): ReleaseNote[] {
  const out: ReleaseNote[] = []
  let note: ReleaseNote | null = null
  let section: ReleaseNote['secciones'][number] | null = null
  for (const line of md.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const v = VERSION.exec(line)
    if (v) {
      note = { version: v[1]!, fecha: v[2] ?? null, secciones: [] }
      section = null
      out.push(note)
      continue
    }
    // Un "## Sin publicar" cierra la versión anterior
    if (/^##\s/.test(line)) { note = section = null; continue }
    const s = /^###\s+(.+)/.exec(line)
    if (note && s) {
      section = { titulo: plain(s[1]!), items: [] }
      note.secciones.push(section)
      continue
    }
    const item = /^\s*[*-]\s+(.+)/.exec(line)
    const text = item && plain(item[1]!)
    if (section && text) section.items.push(text)
  }
  return out
}

const WINDOWS_ONLY = /\bWindows\b|\bWin \+|\bImpr Pant\b/

/** Lo que nombra a Windows o a sus teclas no existe en macOS. */
export const forMac = (notes: readonly ReleaseNote[]): ReleaseNote[] => notes.map(n => ({
  ...n, secciones: n.secciones.map(s => ({ ...s, items: s.items.filter(i => !WINDOWS_ONLY.test(i)) })).filter(s => s.items.length)
}))
