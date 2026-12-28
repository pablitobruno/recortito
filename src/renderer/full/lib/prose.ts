export type Block = { kind: 'h'; text: string } | { kind: 'p'; text: string } | { kind: 'li'; text: string } | { kind: 'pre'; text: string } | { kind: 'table'; head: string[]; rows: string[][] }

const inline = (s: string): string => s.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\*\*(.+?)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1').replace(/<(https?:[^>]+)>/g, '$1').trim()
const cells = (line: string): string[] => line.trim().replace(/^\||\|$/g, '').split('|').map(inline)

/** Lo justo para mostrar los documentos propios de la app (privacidad y licencias). Nunca produce HTML. */
export function parseProse(md: string): Block[] {
  const out: Block[] = [], lines = md.replace(/^\uFEFF/, '').split(/\r?\n/)
  let par: string[] = []
  const flush = (): void => { if (par.length) out.push({ kind: 'p', text: inline(par.join(' ')) }); par = [] }
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!
    if (line.startsWith('```')) {
      flush()
      const body: string[] = []
      while (++i < lines.length && !lines[i]!.startsWith('```')) body.push(lines[i]!)
      out.push({ kind: 'pre', text: body.join('\n').trim() })
    } else if (/^#{1,6}\s/.test(line)) { flush(); out.push({ kind: 'h', text: inline(line.replace(/^#+\s+/, '')) })
    } else if (/^\s*([-*]|\d+\.)\s+/.test(line)) { flush(); out.push({ kind: 'li', text: inline(line.replace(/^\s*([-*]|\d+\.)\s+/, '')) })
    } else if (line.startsWith('|') && /^\|[\s:|-]+\|?\s*$/.test(lines[i + 1] ?? '')) {
      flush()
      const head = cells(line), rows: string[][] = []
      for (i += 2; i < lines.length && lines[i]!.startsWith('|'); i++) rows.push(cells(lines[i]!))
      i--
      out.push({ kind: 'table', head, rows })
    } else if (!line.trim()) flush()
    else par.push(line.trim())
  }
  flush()
  return out
}
