import type { UpdateMode, UpdateState } from '../../../shared/types'

export interface UpdateView { text: string; percent?: number; /** Texto del botón que llama a updates:install. */ install?: string; problem?: boolean }

/** Estado de las actualizaciones en palabras. `when` da formato a la fecha de la última búsqueda. */
export function updateView(state: UpdateState, mode: UpdateMode, when: (at: number) => string): UpdateView {
  if (mode === 'off') return { text: 'Esta copia de la app no busca actualizaciones.' }
  if (mode === 'store') return { text: 'Las instala Microsoft Store.' }
  switch (state.s) {
    case 'idle': return { text: 'Todavía no se buscó.' }
    case 'checking': return { text: 'Buscando…' }
    case 'none': return { text: `Tenés la última versión. Se buscó ${when(state.at)}.` }
    case 'available': return mode === 'notify'
      ? { text: `Hay una versión nueva: ${state.version}. Se descarga desde la página del proyecto.`, install: 'Ir a la descarga' }
      : { text: `Hay una versión nueva: ${state.version}.`, install: 'Descargar' }
    case 'downloading': return { text: `Descargando la versión ${state.version}: ${Math.round(state.percent)} %`, percent: state.percent }
    case 'ready': return { text: `La versión ${state.version} está lista. Se instala al reiniciar la app.`, install: 'Reiniciar ahora' }
    case 'error': return { text: state.message, problem: true }
  }
}
