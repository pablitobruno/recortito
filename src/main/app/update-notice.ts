import type { UpdateMode, UpdateState } from '../../shared/types'
import type { StateStore } from './state'
import type { Toast } from './toast'

/** Donde la app no se actualiza sola, avisa una vez por versión: quien usa solo Lite nunca vería la marca en Completa. */
export function createUpdateNotice({ mode, busy, state, toast }: {
  mode(): UpdateMode
  /** Hay una captura en curso, o Completa ya lo está mostrando. */
  busy(): boolean
  state: StateStore
  toast: Pick<Toast, 'show'>
}): (s: UpdateState) => void {
  return s => {
    if (s.s !== 'available' || mode() !== 'notify' || state.get().toldUpdate === s.version || busy()) return
    state.set({ toldUpdate: s.version })
    toast.show({ id: null, kind: 'ok', title: `Hay una versión nueva: ${s.version}`, detail: 'Abrí Novedades en Recortito para ir a la descarga.' })
  }
}
