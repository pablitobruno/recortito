// Mensajes entre main y el utilityProcess (worker.ts).
import type { CodeHit, Pixels } from '../../shared/types'
import type { RawLine } from './layout'

export type Job = 'text' | 'codes'
export interface Results { text: RawLine[]; codes: CodeHit[] }
export type ToWorker = { kind: 'init'; tessdata: string[]; wasm: string } | { kind: Job; id: number; pixels: Pixels }
export type FromWorker = { id: number; ok: true; value: Results[Job] } | { id: number; ok: false; error: string }

/** Tesseract tarda mucho más que Windows: una pantalla 4K llena puede pasar los 20 segundos. */
export const textTimeout = (px: Pixels): number => 30_000 + (px.width * px.height) / 1e6 * 10_000
export const codesTimeout = (px: Pixels): number => 15_000 + (px.width * px.height) / 1e6 * 1_000
