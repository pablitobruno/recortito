import { join } from 'node:path'

export interface ResourcePaths {
  /** Script de Windows PowerShell con el lector de texto del sistema. */
  ocrScript: string
  /** Archivos .traineddata.gz de Tesseract (spa y eng). */
  tessdata: string[]
  /** zxing_reader.wasm */
  wasm: string
  /** Entrada del utilityProcess, compilada por electron-vite. */
  worker: string
}

/**
 * Dónde está cada archivo. `appPath` = app.getAppPath(), `resourcesPath` = process.resourcesPath.
 *
 * Empaquetado (electron-builder) tiene que quedar así:
 *
 *   resources/ocr/ocr.ps1                 <- extraResources desde resources/ocr (PowerShell no puede leer dentro de asar)
 *   resources/tessdata/spa.traineddata.gz <- extraResources desde node_modules/@tesseract.js-data/spa/4.0.0_best_int
 *   resources/tessdata/eng.traineddata.gz <- extraResources desde node_modules/@tesseract.js-data/eng/4.0.0_best_int
 *   resources/app.asar                    <- out/** y las dependencias de producción completas; tesseract.js,
 *                                            tesseract.js-core y zxing-wasm funcionan desde adentro, sin asarUnpack
 */
export function resourcePaths(appPath: string, resourcesPath: string, packaged: boolean): ResourcePaths {
  const modules = join(appPath, 'node_modules')
  const data = (lang: string): string => packaged
    ? join(resourcesPath, 'tessdata', `${lang}.traineddata.gz`)
    : join(modules, '@tesseract.js-data', lang, '4.0.0_best_int', `${lang}.traineddata.gz`)
  return {
    ocrScript: packaged ? join(resourcesPath, 'ocr', 'ocr.ps1') : join(appPath, 'resources', 'ocr', 'ocr.ps1'),
    tessdata: [data('spa'), data('eng')],
    wasm: join(modules, 'zxing-wasm', 'dist', 'reader', 'zxing_reader.wasm'),
    worker: join(appPath, 'out', 'main', 'recognizer.js')
  }
}
