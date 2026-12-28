type Tree = Record<string, unknown>
const isTree = (v: unknown): v is Tree => typeof v === 'object' && v !== null && !Array.isArray(v)

/**
 * Rutas de lo que se pidió guardar y main dejó distinto. El almacén descarta sin avisar lo que no sirve,
 * y el control quedaría mostrando un valor que no existe.
 */
export function rejected(patch: unknown, result: unknown, at = ''): string[] {
  if (!isTree(patch)) return JSON.stringify(patch) === JSON.stringify(result) ? [] : [at]
  return Object.entries(patch).flatMap(([k, v]) => v === undefined ? [] : rejected(v, isTree(result) ? result[k] : undefined, at ? `${at}.${k}` : k))
}
