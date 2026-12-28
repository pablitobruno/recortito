import type { CaptureMode, HotkeyId } from '../../../shared/types'
import type { IconRole } from '../../common'

export type Way = 'lite' | 'direct'
export interface ModeInfo { mode: CaptureMode; icon: IconRole; label: string; text: string; /** Lo que cambia al capturar directo, que no deja elegir. */ direct?: string; /** Atajo directo que tiene este modo, si existe. */ hotkey?: HotkeyId }

export const modes: readonly ModeInfo[] = [
  { mode: 'region', icon: 'region', label: 'Rectángulo', text: 'Marcá una zona de la pantalla', hotkey: 'directRegion' },
  { mode: 'freehand', icon: 'freehand', label: 'Forma libre', text: 'Dibujá el contorno a mano' },
  { mode: 'window', icon: 'window', label: 'Ventana', text: 'Aunque otra la esté tapando', direct: 'La que estabas usando, aunque otra la tape', hotkey: 'directWindow' },
  { mode: 'monitor', icon: 'monitor', label: 'Monitor', text: 'Una pantalla completa a elección', direct: 'La pantalla donde está el puntero' },
  { mode: 'fullscreen', icon: 'fullscreen', label: 'Pantalla completa', text: 'Todos los monitores juntos', hotkey: 'directFullscreen' },
  { mode: 'last-region', icon: 'last-region', label: 'Última región', text: 'La misma zona de la vez anterior', hotkey: 'lastRegion' }
]

export const modeName = (mode: CaptureMode): string => modes.find(m => m.mode === mode)?.label ?? 'Captura'

export const textOf = (m: ModeInfo, way: Way): string => way === 'direct' ? m.direct ?? m.text : m.text

/** El atajo principal abre la barra en modo rectángulo. Los de los demás modos capturan directo: para editar no sirven. */
export const hotkeyOf = (m: ModeInfo, way: Way): HotkeyId | undefined => way === 'direct' ? m.hotkey : m.mode === 'region' ? 'lite' : undefined

export const hotkeyNames: Record<HotkeyId, { title: string; text: string; icon: IconRole }> = {
  lite: { title: 'Interfaz Lite', text: 'Congela la pantalla para capturar, marcar y entregar en el momento', icon: 'capture' },
  full: { title: 'Interfaz Completa', text: 'Abre esta ventana', icon: 'edit' },
  directRegion: { title: 'Rectángulo directo', text: 'Elegís la zona y corren las acciones automáticas', icon: 'region' },
  directWindow: { title: 'Ventana activa', text: 'Captura el programa que estás usando', icon: 'window' },
  directFullscreen: { title: 'Pantalla completa', text: 'Captura todos los monitores', icon: 'fullscreen' },
  lastRegion: { title: 'Última región', text: 'Repite la misma zona de la vez anterior', icon: 'last-region' },
  text: { title: 'Leer texto', text: 'Marcás una zona y su texto queda copiado', icon: 'text-scan' },
  color: { title: 'Elegir color', text: 'Toma el color de cualquier punto de la pantalla', icon: 'color' }
}
