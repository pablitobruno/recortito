// Qué conviene de cada servicio y cómo empezar a usarlo. Los pasos se revisaron en las páginas de cada uno el 2026-12-27.
export interface Link { label: string; url: string }
export interface Step { text: string; link?: Link }
export interface Way { name: string; steps: readonly Step[] }
export interface Guide {
  /** Para qué conviene, en una línea. */
  best: string
  recommended?: boolean
  sites: readonly Link[]
  /** Más de una forma cuando el mismo tipo de servicio lo dan varias empresas. */
  ways?: readonly Way[]
}

const WEB = 'Sitio web'

export const guides: Readonly<Record<string, Guide | undefined>> = {
  tmpfiles: { best: 'Para pasar algo rápido: no pide cuenta y se borra solo a los 2 días. El enlace abre una página con publicidad', recommended: true, sites: [{ label: WEB, url: 'https://tmpfiles.org/' }] },
  basepic: { best: 'Sin cuenta ni publicidad: se borra solo a los 7 días, o antes si querés', sites: [{ label: WEB, url: 'https://basepic.com/' }] },
  olrite: { best: 'Sin cuenta ni publicidad, para algo de un rato: se borra solo al día siguiente', sites: [{ label: WEB, url: 'https://olrite.lol/' }] },
  catbox: { best: 'Sin cuenta y sin fecha de vencimiento, pero después no la podés borrar', sites: [{ label: WEB, url: 'https://catbox.moe/' }] },
  imgbb: {
    best: 'Para enlaces que duren y que puedas borrar: se usa con tu cuenta', recommended: true, sites: [{ label: WEB, url: 'https://imgbb.com/' }],
    ways: [{ name: 'ImgBB', steps: [
      { text: 'Creá una cuenta en ImgBB, o entrá con la tuya.', link: { label: 'Abrir ImgBB', url: 'https://imgbb.com/signup' } },
      { text: 'Con la sesión iniciada, abrí la página para programas («API») y pedí tu clave con el botón «Get API key».', link: { label: 'Abrir la página de la clave', url: 'https://api.imgbb.com/' } },
      { text: 'Copiá la clave, pegala acá abajo y tocá «Guardar clave».' }
    ] }]
  },
  s3: {
    best: 'Las imágenes quedan en tu propio espacio, en Cloudflare, Backblaze u otra empresa. Lleva más pasos',
    sites: [{ label: 'Cloudflare R2', url: 'https://www.cloudflare.com/developer-platform/products/r2/' }, { label: 'Backblaze B2', url: 'https://www.backblaze.com/cloud-storage' }],
    ways: [
      { name: 'Cloudflare R2', steps: [
        { text: 'Entrá a tu cuenta de Cloudflare, abrí «R2 object storage» y activalo. Pide completar una suscripción; hasta 10 GB por mes no se cobra.', link: { label: 'Abrir Cloudflare', url: 'https://dash.cloudflare.com/?to=/:account/r2/overview' } },
        { text: 'Tocá «Create bucket», ponele un nombre y confirmá. Ese nombre va acá abajo en «Espacio (bucket)».' },
        { text: 'De vuelta en R2, junto a «API Tokens» tocá «Manage» y creá uno con el permiso «Object Read & Write», solo para ese espacio.' },
        { text: 'Copiá «Access Key ID» en «Identificador de la clave» y «Secret Access Key» en «Clave secreta». La secreta se muestra una sola vez.' },
        { text: 'En «Servidor» poné https://ID-DE-TU-CUENTA.r2.cloudflarestorage.com, con el identificador de tu cuenta de Cloudflare, y en «Región», auto.' }
      ] },
      { name: 'Backblaze B2', steps: [
        { text: 'Creá una cuenta de B2 Cloud Storage, o entrá con la tuya. Los primeros 10 GB no se cobran.', link: { label: 'Abrir Backblaze', url: 'https://www.backblaze.com/sign-up/cloud-storage' } },
        { text: 'En «Buckets» tocá «Create a Bucket», ponele un nombre y dejalo en «Private». Ese nombre va acá abajo en «Espacio (bucket)».' },
        { text: 'Copiá el valor de «Endpoint» en «Servidor», con https:// adelante. En «Región» va la parte del medio: si dice s3.us-east-005.backblazeb2.com, es us-east-005.' },
        { text: 'En «Application Keys» tocá «Add a New Application Key», elegí ese espacio y el permiso «Read and Write».' },
        { text: 'Copiá «keyID» en «Identificador de la clave» y «applicationKey» en «Clave secreta». La secreta se muestra una sola vez.' }
      ] },
      { name: 'Otro', steps: [
        { text: 'Sirve cualquier servicio que diga ser compatible con S3. Creá ahí un espacio (bucket) y una clave que pueda leer y escribir solo en él.' },
        { text: 'Completá los datos de acá abajo con los que te muestre el servicio: servidor (endpoint), región, espacio, identificador y clave secreta.' }
      ] }
    ]
  }
}

/** Las que se muestran en Configuración, de la más simple a la más completa. */
export const suggested = ['tmpfiles', 'basepic', 'imgbb', 's3'] as const
