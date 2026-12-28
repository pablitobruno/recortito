import { call, platform } from '../../common'
import type { Doc } from '../../../shared/doc'
import type { Action, ActionResult, CaptureMode, Intent } from '../../../shared/types'
import { app } from './app.svelte'
import { attempt, notices, notify, type Notice, type NoticeAction } from './notice.svelte'
import { session } from './session.svelte'
import { take } from './take.svelte'

/** Acciones en curso, para no repetirlas con un doble clic. */
class Running {
  now = $state.raw<ReadonlySet<Action>>(new Set())
  set(a: Action, on: boolean): void {
    const next = new Set(this.now)
    if (on) next.add(a)
    else next.delete(a)
    this.now = next
  }
}
export const running = new Running()

const fileName = (path: string): string => path.replace(/^.*[\\/]/, '')
export const openLink = (url: string): Promise<void> => attempt(() => call('app:open-external', url))
export const showFile = (path: string): Promise<void> => attempt(() => call('app:show-file', path))
export async function copyText(text: string, done: string): Promise<void> {
  await attempt(async () => { await call('clipboard:text', text); notify({ kind: 'success', text: done }) })
}

const copyLink = (label: string, url: string): NoticeAction => ({ label, done: 'Copiado', async run() {
  try { await call('clipboard:text', url) } catch (e) { throw new Error('No se pudo copiar el enlace: otro programa está usando el portapapeles. Probá de nuevo.', { cause: e }) }
} })

export function noticeFor(id: string, r: ActionResult): Notice | null {
  if (r.cancelled) return null
  if (!r.ok) return { kind: 'error', text: r.message ?? 'No se pudo completar la acción. Probá de nuevo.', ...(r.refused && { actions: [{ label: 'Elegir otro servicio', run: () => run(id, 'upload', true) }] }) }
  const { path, url, deleteUrl } = r
  switch (r.action) {
    case 'copy': return { kind: 'success', text: 'Imagen copiada' }
    case 'save': case 'save-as':
      return { kind: 'success', text: path ? `Se guardó ${fileName(path)}` : 'Imagen guardada', ...(path && { actions: [{ label: platform() === 'darwin' ? 'Mostrar en el Finder' : 'Mostrar en carpeta', run: () => showFile(path) }] }) }
    case 'upload':
      if (deleteUrl) return {
        kind: 'warning', keep: true, text: `${r.message ?? 'Enlace copiado.'} Sin historial, el enlace para borrarla no queda guardado: copialo ahora si lo vas a necesitar.`,
        // Los dos: copiar uno reemplaza al otro en el portapapeles
        actions: [...(url ? [copyLink('Copiar enlace', url)] : []), copyLink('Copiar enlace de borrado', deleteUrl)]
      }
      return { kind: r.message ? 'warning' : 'success', text: r.message ?? 'Enlace copiado', ...(url && { actions: [{ label: 'Abrir enlace', run: () => openLink(url) }] }) }
    case 'pin': return { kind: 'success', text: 'Fijada en la pantalla' }
    case 'text': return { kind: 'success', text: r.message ?? 'Texto copiado' }
    case 'edit': return null
  }
}

/** La última copia de imagen, terminada o no. */
let copying: Promise<void> = Promise.resolve()
/** Número del portapapeles del sistema, sin contar una copia propia que todavía se está escribiendo. */
export const clipboardStamp = async (): Promise<number | null> => { await copying; return call('clipboard:stamp') }

export async function run(id: string, action: Action, elsewhere?: boolean): Promise<void> {
  if (running.now.has(action)) return
  running.set(action, true)
  notices.settle()
  const job = attempt(async () => {
    // Lo que se entrega tiene que ser lo que se ve en el editor
    let shown: Doc | null = null
    if (id === session.id) {
      session.stage?.confirmCrop()
      // Lo que se dibuje mientras se guarda ya no entra
      const saved = session.flush()
      shown = session.doc
      await saved
    }
    const r = await call('capture:run', id, action, elsewhere)
    if (r.ok && shown && KEEPS.includes(action)) session.delivered(id, shown)
    const notice = noticeFor(id, r)
    if (notice) notify(notice)
  })
  if (action === 'copy') copying = job
  try { await job } finally { running.set(action, false) }
}
/** Después de estas, la imagen queda en algún lado fuera de la app. */
const KEEPS: readonly Action[] = ['copy', 'save', 'save-as', 'upload']

export const capture = (intent: Intent, mode: CaptureMode, delay?: number): Promise<void> => {
  notices.settle()
  app.skipWelcome()
  return attempt(() => call('capture:start', { intent, mode, ...(delay === undefined ? {} : { delay }) }))
}
/** Con la espera y el modo que se ven en «Nueva captura». */
export const shoot = (mode: CaptureMode): Promise<void> => capture(take.way, mode, take.delay)
