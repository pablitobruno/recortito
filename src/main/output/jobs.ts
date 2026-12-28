import type { Format, Pixels } from '../../shared/types'
import { encodeBmp, encodeGif, encodePdf, encodeTiff, shrink, toBgra } from './encode'
import { decodePng, encodePng } from './png'

export type Job =
  | { t: 'encode'; px: Pixels; format: Exclude<Format, 'jpg'>; dpi: number; /** 1 rápido, 9 chico */ level: number }
  | { t: 'bgra'; px: Pixels; /** Reducir hasta este recuadro */ max?: { width: number; height: number } }
  | { t: 'decode'; png: Uint8Array }

export type JobOut<J extends Job> = J['t'] extends 'encode' ? Uint8Array : Pixels

export type Request = { id: number; job: Job }
export type Reply = { id: number; ok: true; out: Uint8Array | Pixels } | { id: number; ok: false; message: string }

export function runJob(job: Job): Uint8Array | Pixels {
  if (job.t === 'decode') return decodePng(job.png)
  if (job.t === 'bgra') {
    const px = job.max ? shrink(job.px, job.max.width, job.max.height) : job.px
    return { width: px.width, height: px.height, data: toBgra(px) }
  }
  switch (job.format) {
    case 'png': return encodePng(job.px, job.dpi, job.level)
    case 'bmp': return encodeBmp(job.px, job.dpi)
    case 'tiff': return encodeTiff(job.px, job.dpi)
    case 'pdf': return encodePdf(job.px, job.dpi)
    case 'gif': return encodeGif(job.px)
  }
}
