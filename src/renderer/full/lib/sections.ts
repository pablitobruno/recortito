import type { FullSection } from '../../../shared/types'
import type { IconRole } from '../../common'

export interface SectionInfo { id: FullSection; icon: IconRole; label: string }
/** Donde se trabaja: arriba en el menú. */
export const work: readonly SectionInfo[] = [
  { id: 'capture', icon: 'capture', label: 'Captura' }, { id: 'editor', icon: 'edit', label: 'Editor' },
  { id: 'history', icon: 'history', label: 'Historial' }, { id: 'share', icon: 'cloud', label: 'Compartir' }
]
/** Sobre la app: al pie. */
export const about: readonly SectionInfo[] = [{ id: 'news', icon: 'news', label: 'Novedades' }, { id: 'settings', icon: 'settings', label: 'Configuración' }]
export const sectionName = (id: FullSection): string => [...work, ...about].find(s => s.id === id)!.label
