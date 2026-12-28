import { extname } from 'node:path'
import type { Format } from '../../shared/types'

export const FORMATS: readonly { format: Format; name: string; extensions: string[] }[] = [
  { format: 'png', name: 'Imagen PNG', extensions: ['png'] },
  { format: 'jpg', name: 'Imagen JPG', extensions: ['jpg', 'jpeg'] },
  { format: 'bmp', name: 'Mapa de bits BMP', extensions: ['bmp'] },
  { format: 'gif', name: 'Imagen GIF', extensions: ['gif'] },
  { format: 'tiff', name: 'Imagen TIFF', extensions: ['tiff', 'tif'] },
  { format: 'pdf', name: 'Documento PDF', extensions: ['pdf'] }
]

export const formatOf = (path: string): Format | null => {
  const ext = extname(path).slice(1).toLowerCase()
  return FORMATS.find(f => f.extensions.includes(ext))?.format ?? null
}
