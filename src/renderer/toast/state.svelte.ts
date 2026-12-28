import type { ToastData } from '../../shared/types'

/** Último aviso recibido. */
export const state = $state<{ data: ToastData | null }>({ data: null })
