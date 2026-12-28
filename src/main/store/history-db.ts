// Único módulo que toca SQLite: si node:sqlite cambia, se reemplaza solo acá.
import * as sqlite from 'node:sqlite'
import type { CaptureMeta, HistoryQuery } from '../../shared/types'

export interface Row {
  id: string; created: number
  /** Medidas de la imagen final. */
  width: number; height: number
  meta: CaptureMeta
  /** null cuando solo existe la imagen aplanada. */
  doc: string | null
  /** Qué archivos hay en disco. */
  hasBase: boolean; hasFinal: boolean
  thumb: Uint8Array | null
  path: string | null; url: string | null; expiresAt: number | null
  /** Un enlace de borrado por cada subida que lo dio, la última primero. */
  removals: Removal[]
  tags: string[]
  hasText: boolean
}
export interface Removal { url: string; deleteUrl: string }
export type NewRow = Pick<Row, 'id' | 'created' | 'width' | 'height' | 'meta' | 'doc' | 'hasBase' | 'hasFinal' | 'thumb'>
export type Output = { path?: string; url?: string; deleteUrl?: string | null; expiresAt?: number | null }

type Raw = Record<string, unknown>

const SCHEMA = `
CREATE TABLE capture(
  id TEXT PRIMARY KEY, created INTEGER NOT NULL, width INTEGER NOT NULL, height INTEGER NOT NULL,
  app TEXT NOT NULL, title TEXT NOT NULL, meta TEXT NOT NULL, doc TEXT, has_base INTEGER NOT NULL, has_final INTEGER NOT NULL,
  thumb BLOB, path TEXT, url TEXT, delete_url TEXT, expires INTEGER, text TEXT NOT NULL DEFAULT '', tags TEXT NOT NULL DEFAULT '');
CREATE INDEX capture_created ON capture(created DESC);
CREATE TABLE tag(capture TEXT NOT NULL REFERENCES capture(id) ON DELETE CASCADE, name TEXT NOT NULL COLLATE NOCASE, PRIMARY KEY(capture, name)) WITHOUT ROWID;
CREATE INDEX tag_name ON tag(name);
CREATE VIRTUAL TABLE capture_fts USING fts5(title, app, text, tags, content='capture', content_rowid='rowid', tokenize="unicode61 remove_diacritics 2");
INSERT INTO capture_fts(capture_fts, rank) VALUES('secure-delete', 1);
CREATE TRIGGER capture_ai AFTER INSERT ON capture BEGIN
  INSERT INTO capture_fts(rowid, title, app, text, tags) VALUES(new.rowid, new.title, new.app, new.text, new.tags); END;
CREATE TRIGGER capture_ad AFTER DELETE ON capture BEGIN
  INSERT INTO capture_fts(capture_fts, rowid, title, app, text, tags) VALUES('delete', old.rowid, old.title, old.app, old.text, old.tags); END;
CREATE TRIGGER capture_au AFTER UPDATE OF title, app, text, tags ON capture BEGIN
  INSERT INTO capture_fts(capture_fts, rowid, title, app, text, tags) VALUES('delete', old.rowid, old.title, old.app, old.text, old.tags);
  INSERT INTO capture_fts(rowid, title, app, text, tags) VALUES(new.rowid, new.title, new.app, new.text, new.tags); END;
PRAGMA user_version = 1;`

/** Subir otra vez pisaba el enlace de borrado anterior. Desde acá `capture.delete_url` queda sin uso. */
const REMOVALS = `
CREATE TABLE removal(id INTEGER PRIMARY KEY, capture TEXT NOT NULL REFERENCES capture(id) ON DELETE CASCADE, url TEXT NOT NULL, delete_url TEXT NOT NULL);
CREATE INDEX removal_capture ON removal(capture);
PRAGMA user_version = 2;`
/** En cada apertura: quien vuelve por un rato a la versión anterior guarda enlaces en la columna vieja. */
const OLD_REMOVALS = `
INSERT INTO removal(capture, url, delete_url) SELECT id, coalesce(url, ''), delete_url FROM capture c WHERE delete_url IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM removal r WHERE r.capture = c.id AND r.delete_url = c.delete_url) ORDER BY created;
UPDATE capture SET delete_url = NULL WHERE delete_url IS NOT NULL;`

const COLUMNS = `c.id, c.created, c.width, c.height, c.meta, c.doc, c.has_base, c.has_final, c.path, c.url, c.expires, c.text <> '' AS has_text,
  (SELECT group_concat(name, char(31)) FROM tag WHERE capture = c.id) AS tag_list,
  (SELECT json_group_array(json_object('url', url, 'deleteUrl', delete_url) ORDER BY id DESC) FROM removal WHERE capture = c.id) AS removals`

/** Cada palabra busca por prefijo, sin acentos ni mayúsculas. null = no hay nada que buscar. */
export function ftsQuery(text: string): string | null {
  const words = text.trim().split(/\s+/).filter(w => /[\p{L}\p{N}]/u.test(w)).slice(0, 12)
  return words.length ? words.map(w => `"${w.replaceAll('"', '""')}"*`).join(' ') : null
}

const toRow = (r: Raw): Row => ({
  id: r.id as string, created: r.created as number, width: r.width as number, height: r.height as number,
  meta: JSON.parse(r.meta as string) as CaptureMeta, doc: r.doc as string | null, hasBase: r.has_base === 1, hasFinal: r.has_final === 1,
  thumb: (r.thumb as Uint8Array | null | undefined) ?? null,
  path: r.path as string | null, url: r.url as string | null, expiresAt: r.expires as number | null,
  removals: JSON.parse(r.removals as string) as Removal[],
  tags: r.tag_list ? (r.tag_list as string).split('\u001f').sort((a, b) => a.localeCompare(b, 'es')) : [], hasText: r.has_text === 1
})

export type HistoryDb = ReturnType<typeof openHistoryDb>

export function openHistoryDb(file: string) {
  // Node está renombrando DatabaseSync a Database
  const Database = (sqlite as unknown as { Database?: typeof sqlite.DatabaseSync }).Database ?? sqlite.DatabaseSync
  const db = new Database(file)
  try {
    // secure_delete: lo borrado se pisa con ceros en vez de quedar en páginas libres
    db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON; PRAGMA secure_delete = ON; PRAGMA busy_timeout = 2000;')
    const v = (db.prepare('PRAGMA user_version').get() as Raw).user_version as number
    if (v < 1) db.exec(`BEGIN; ${SCHEMA} COMMIT;`)
    if (v < 2) db.exec(`BEGIN; ${REMOVALS} COMMIT;`)
    db.exec(`BEGIN; ${OLD_REMOVALS} COMMIT;`)
    const check = db.prepare('PRAGMA quick_check(1)').get() as Raw
    if (check.quick_check !== 'ok') throw new Error(`Base dañada: ${String(check.quick_check)}`)
  } catch (e) { db.close(); throw e }

  const insert = db.prepare('INSERT INTO capture(id, created, width, height, app, title, meta, doc, has_base, has_final, thumb) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
  const edit = db.prepare('UPDATE capture SET width = ?, height = ?, doc = ?, has_base = ?, has_final = ?, thumb = ? WHERE id = ?')
  const one = db.prepare(`SELECT ${COLUMNS}, c.thumb FROM capture c WHERE c.id = ?`)
  const thumb = db.prepare('SELECT thumb FROM capture WHERE id = ?')
  const setText = db.prepare('UPDATE capture SET text = ? WHERE id = ?')
  const getText = db.prepare('SELECT text FROM capture WHERE id = ?')
  const del = db.prepare('DELETE FROM capture WHERE id = ?')
  const delTags = db.prepare('DELETE FROM tag WHERE capture = ?')
  const addTag = db.prepare('INSERT OR IGNORE INTO tag(capture, name) SELECT id, ? FROM capture WHERE id = ?')
  // Hay servicios que dan siempre el mismo enlace de borrado
  const addRemoval = db.prepare('INSERT INTO removal(capture, url, delete_url) SELECT id, ?1, ?2 FROM capture WHERE id = ?3 AND NOT EXISTS (SELECT 1 FROM removal WHERE capture = ?3 AND delete_url = ?2)')
  const setTags = db.prepare('UPDATE capture SET tags = ? WHERE id = ?')

  const tx = <T>(fn: () => T): T => {
    db.exec('BEGIN IMMEDIATE')
    try { const r = fn(); db.exec('COMMIT'); return r } catch (e) { db.exec('ROLLBACK'); throw e }
  }

  return {
    insert: (r: NewRow): void => {
      insert.run(r.id, r.created, r.width, r.height, r.meta.app, r.meta.title, JSON.stringify(r.meta), r.doc, +r.hasBase, +r.hasFinal, r.thumb)
    },
    edit: (r: Omit<NewRow, 'created' | 'meta'>): boolean =>
      Number(edit.run(r.width, r.height, r.doc, +r.hasBase, +r.hasFinal, r.thumb, r.id).changes) > 0,
    get: (id: string): Row | null => { const r = one.get(id) as Raw | undefined; return r ? toRow(r) : null },
    thumb: (id: string): Uint8Array | null => ((thumb.get(id) as Raw | undefined)?.thumb as Uint8Array | null | undefined) ?? null,
    setText: (id: string, text: string): boolean => Number(setText.run(text, id).changes) > 0,
    text: (id: string): string => ((getText.get(id) as Raw | undefined)?.text as string | undefined) ?? '',
    /** Dice si la captura está en el historial. */
    setOutput(id: string, o: Output): boolean {
      const set: string[] = [], args: (string | number | null)[] = []
      const put = (col: string, v: string | number | null | undefined): void => { if (v !== undefined) { set.push(`${col} = ?`); args.push(v) } }
      put('path', o.path); put('url', o.url); put('expires', o.expiresAt)
      return tx(() => {
        if (o.deleteUrl) addRemoval.run(o.url ?? '', o.deleteUrl, id)
        return set.length > 0 && Number(db.prepare(`UPDATE capture SET ${set.join(', ')} WHERE id = ?`).run(...args, id).changes) > 0
      })
    },
    setTags: (id: string, tags: string[]): void => tx(() => {
      delTags.run(id)
      for (const t of tags) addTag.run(t, id)
      setTags.run(tags.join(' '), id)
    }),
    tags: (): string[] => (db.prepare('SELECT MIN(name) AS name FROM tag GROUP BY name COLLATE NOCASE').all() as Raw[])
      .map(r => r.name as string).sort((a, b) => a.localeCompare(b, 'es')),
    list(q: HistoryQuery): Row[] {
      const where: string[] = [], args: (string | number)[] = []
      let from = 'capture c'
      if (q.text?.trim()) {
        const match = ftsQuery(q.text)
        if (!match) return []
        from = 'capture_fts f JOIN capture c ON c.rowid = f.rowid'
        where.push('capture_fts MATCH ?'); args.push(match)
      }
      if (q.tag) { where.push('EXISTS(SELECT 1 FROM tag t WHERE t.capture = c.id AND t.name = ?)'); args.push(q.tag) }
      if (q.before !== undefined) { where.push('c.created < ?'); args.push(q.before) }
      args.push(Math.min(500, Math.max(1, Math.floor(q.limit ?? 60))))
      return (db.prepare(`SELECT ${COLUMNS}, c.thumb FROM ${from} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY c.created DESC LIMIT ?`).all(...args) as Raw[]).map(toRow)
    },
    /** Las que sobran del límite. Por orden de llegada: si el reloj se atrasó, la recién hecha no es la más vieja. */
    beyond: (max: number): string[] => (db.prepare('SELECT id FROM capture ORDER BY rowid DESC LIMIT -1 OFFSET ?').all(max) as Raw[]).map(r => r.id as string),
    /** Las que tienen algo editado y conservan el original. */
    withOriginal: (): { id: string; doc: string }[] => db.prepare('SELECT id, doc FROM capture WHERE has_base = 1 AND has_final = 1 AND doc IS NOT NULL').all() as { id: string; doc: string }[],
    hasPath: (path: string): boolean => db.prepare('SELECT 1 FROM capture WHERE path = ? LIMIT 1').get(path) !== undefined,
    files: (): Map<string, { base: boolean; final: boolean }> =>
      new Map((db.prepare('SELECT id, has_base, has_final FROM capture').all() as Raw[]).map(r => [r.id as string, { base: r.has_base === 1, final: r.has_final === 1 }])),
    lastCreated: (): number => ((db.prepare('SELECT MAX(created) AS m FROM capture').get() as Raw).m as number | null) ?? 0,
    remove: (ids: string[]): void => tx(() => { for (const id of ids) del.run(id) }),
    /** Saca del registro de escritura los restos de lo que se borró u ocultó. */
    scrub: (): void => { db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').all() },
    close: (): void => db.close()
  }
}
