import { getContext, hasContext, setContext } from 'svelte'

/** Los controles dentro de SettingsCard toman su nombre y su descripción del texto de la tarjeta. */
export interface Field { labelId: string; descriptionId: string | undefined }
const KEY = Symbol('field')

export const provideField = (field: Field): void => { setContext(KEY, field) }
export const useField = (): Field | undefined => hasContext(KEY) ? getContext<Field>(KEY) : undefined
