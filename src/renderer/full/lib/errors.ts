/** Texto para mostrar. */
export const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e)).trim() || 'Ocurrió un problema inesperado. Probá de nuevo.'
