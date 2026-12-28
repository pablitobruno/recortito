import type { Settings } from '../../../shared/settings'
import type { UploadHost } from '../../../shared/types'

export const S3 = 's3'
const HOUR = 3600, DAY = 24 * HOUR

const hostname = (url: string): string => URL.canParse(url) ? new URL(url).host : ''
const secure = (url: string): boolean => {
  if (!URL.canParse(url)) return false
  const u = new URL(url)
  return u.protocol === 'https:' || (u.protocol === 'http:' && /^(localhost|127(\.\d+){3}|\[::1\])$/.test(u.hostname))
}

export interface Facts { who: string; life: string; removal: string }

/** Lo que hay que saber antes de elegir: quién recibe la imagen, cuánto dura y si se puede borrar. */
export function factsOf(h: UploadHost, s3: Settings['share']['s3']): Facts {
  if (h.id === S3) return {
    who: hostname(s3.endpoint) || 'Tu propio servidor',
    life: s3.publicBase ? 'Sin vencimiento' : `El enlace dura ${lifeText(s3.linkDays * DAY)}; la imagen queda en tu espacio`,
    removal: 'Sí, desde tu propio espacio'
  }
  return {
    who: hostname(h.url) || h.url,
    life: h.expires ? lifeText(h.expires) : h.builtin ? 'Sin vencimiento' : 'El servicio no lo informa',
    removal: h.deleteTemplate ? 'Sí, con el enlace de borrado que queda en el historial' : 'No'
  }
}

export function lifeText(seconds: number): string {
  const [n, one, many] = seconds % DAY === 0 && seconds >= DAY ? [seconds / DAY, 'día', 'días'] : [Math.round(seconds / HOUR), 'hora', 'horas']
  return `${n} ${n === 1 ? one : many}`
}

const list = new Intl.ListFormat('es', { type: 'conjunction' })
/** Qué falta para poder subir, o null si está listo. */
export function missingFor(h: UploadHost, s3: Settings['share']['s3'], hasKey: boolean): string | null {
  if (h.id === S3) {
    const empty = ([['servidor', s3.endpoint], ['región', s3.region], ['espacio', s3.bucket], ['identificador de la clave', s3.accessKeyId]] as const).filter(([, v]) => !v).map(([name]) => name)
    if (empty.length) return `${empty.length === 1 ? 'Falta un dato' : 'Faltan datos'}: ${list.format(empty)}.`
    if (!secure(s3.endpoint)) return 'El servidor tiene que empezar con https://'
    if (s3.publicBase && !secure(s3.publicBase)) return 'La dirección pública tiene que empezar con https://'
  }
  return h.needsKey && !hasKey ? (h.id === S3 ? 'Falta la clave secreta.' : `Falta tu clave de ${h.name}.`) : null
}

export const addressProblem = (url: string): string | undefined => !url.trim() || secure(url.trim()) ? undefined : 'Tiene que ser una dirección que empiece con https://'

/** Permisos guardados que corresponden a este destino. El de S3 lleva servidor y espacio. */
export const consentsOf = (h: UploadHost, accepted: readonly string[]): string[] => accepted.filter(id => id === h.id || (h.id === S3 && id.startsWith('s3:')))
