// Destinos incluidos, descriptos como datos. El motor es el mismo que usan los .sxcu importados.
import type { UploadHost } from '../../shared/types'
import type { Settings } from '../../shared/settings'

export const S3_ID = 's3'

export const builtinHosts: readonly UploadHost[] = [
  {
    id: 'tmpfiles', name: 'tmpfiles.org', builtin: true, method: 'POST',
    url: 'https://tmpfiles.org/api/v1/upload',
    body: 'multipart', args: { expire: '172800' }, fileField: 'file',
    urlTemplate: '{json:data.url}', errorTemplate: '{json:message}', maxBytes: 100_000_000, expires: 48 * 3600,
    notice: 'Servicio gratuito de terceros, sin cuenta. Cualquiera que tenga el enlace puede ver la imagen, en una página que muestra publicidad, incluso de apuestas. El enlace vence a los 2 días y no se puede borrar antes.'
  },
  {
    id: 'basepic', name: 'BasePic', builtin: true, method: 'POST',
    // El cuerpo es la imagen: con un formulario, el máximo baja a 16 MB
    url: 'https://basepic.com/api/v1/images', params: { filename: '{filename}', expires_in_days: '7' },
    body: 'binary',
    urlTemplate: '{json:image_url}', deleteTemplate: '{json:page_url}#delete={json:delete_key}', errorTemplate: '{json:error}', maxBytes: 50_000_000, expires: 7 * 86_400,
    notice: 'Servicio gratuito de terceros, sin cuenta. Cualquiera que tenga el enlace puede ver la imagen, que se abre sola, sin publicidad. El enlace vence a los 7 días y la podés borrar antes. Quienes lo manejan pueden revisar lo que se sube y guardan tu dirección IP: no lo uses para capturas con datos privados.'
  },
  {
    id: 'olrite', name: 'Olrite', builtin: true, method: 'POST',
    url: 'https://olrite.lol/api/upload',
    body: 'multipart', fileField: 'file',
    urlTemplate: '{json:url}', deleteTemplate: '{json:delete_url}', errorTemplate: '{json:error}', maxBytes: 64_000_000, expires: 86_400,
    notice: 'Servicio gratuito de terceros, sin cuenta. Cualquiera que tenga el enlace puede ver la imagen, que se abre sola, sin publicidad. El enlace vence al día siguiente y la podés borrar antes. Es un proyecto chico y no publica condiciones de uso: no lo uses para capturas con datos privados.'
  },
  {
    id: 'catbox', name: 'Catbox', builtin: true, method: 'POST',
    url: 'https://catbox.moe/user/api.php',
    body: 'multipart', args: { reqtype: 'fileupload' }, fileField: 'fileToUpload',
    urlTemplate: '{response}', errorTemplate: '{response}', maxBytes: 200_000_000, expires: null,
    notice: 'Servicio gratuito de terceros, sin cuenta. Atención: no vas a poder borrar la imagen, que queda publicada hasta que pasen 2 años sin que nadie la abra. No lo uses para capturas con datos privados.'
  },
  {
    id: 'imgbb', name: 'ImgBB', builtin: true, method: 'POST',
    url: 'https://api.imgbb.com/1/upload', params: { key: '{key}' },
    body: 'multipart', fileField: 'image',
    urlTemplate: '{json:data.url}', deleteTemplate: '{json:data.delete_url}', errorTemplate: '{json:error.message}',
    maxBytes: 32_000_000, expires: null, needsKey: true,
    notice: 'Usa tu propia clave de ImgBB y sus condiciones, que piden un uso personal y no comercial. Cualquiera que tenga el enlace puede ver la imagen, que no vence. La podés borrar con el enlace de borrado que queda en el historial.'
  }
]

/** Almacenamiento propio compatible con S3, armado con lo que el usuario completó en Compartir. */
export function s3Host(s3: Settings['share']['s3']): UploadHost {
  const where = [s3.bucket, URL.canParse(s3.endpoint) ? new URL(s3.endpoint).host : s3.endpoint].filter(Boolean).join(' en ')
  return {
    id: S3_ID, name: 'Almacenamiento S3 propio', builtin: true, method: 'PUT', url: s3.endpoint, body: 'binary', urlTemplate: '',
    maxBytes: 5_000_000_000, expires: s3.publicBase ? null : s3.linkDays * 86_400, needsKey: true,
    notice: `La imagen se sube a tu espacio${where ? ` (${where})` : ''}. ` + (s3.publicBase
      ? 'El enlace usa tu dirección pública y no vence.'
      : `El enlace vence ${s3.linkDays === 1 ? 'al día siguiente' : `a los ${s3.linkDays} días`}, pero la imagen queda guardada en tu espacio.`)
  }
}

export interface Shortener { id: string; name: string; request: (url: string) => string; read: (body: string) => string }

export const shorteners: readonly Shortener[] = [
  {
    id: 'is.gd', name: 'is.gd', request: u => `https://is.gd/create.php?format=json&url=${encodeURIComponent(u)}`,
    read: body => {
      const r = JSON.parse(body) as { shorturl?: string; errormessage?: string }
      if (!r.shorturl) throw new Error(r.errormessage ?? 'respuesta vacía')
      return r.shorturl
    }
  },
  { id: 'da.gd', name: 'da.gd', request: u => `https://da.gd/s?url=${encodeURIComponent(u)}`, read: body => body }
]
