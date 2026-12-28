/** Escala de una captura fijada: la usan la rueda, en la ventana, y el menú, en main. */
export const ZOOM = { min: .1, max: 8 }
export const OPACITY = { min: .2, max: 1 }
const STEP = 1.1

const clamp = (v: number, { min, max }: { min: number; max: number }): number => Math.min(max, Math.max(min, v))
export const clampZoom = (z: number): number => clamp(z, ZOOM)
export const clampOpacity = (v: number): number => clamp(v, OPACITY)

/** Un paso de rueda. Al pasar por el tamaño original se detiene ahí. */
export function nextZoom(zoom: number, notches: number): number {
  const z = clampZoom(zoom * STEP ** notches)
  return (zoom < .999 && z > 1) || (zoom > 1.001 && z < 1) ? 1 : z
}
export const nextOpacity = (value: number, notches: number): number => clampOpacity(Math.round((value + notches * .1) * 10) / 10)
