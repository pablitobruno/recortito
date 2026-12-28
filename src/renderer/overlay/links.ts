/** La dirección tal como la va a recibir el navegador, o null si no es una página web que se pueda abrir. */
export function webLink(text: string): string | null {
  const raw = text.trim(), full = /^www\./i.test(raw) ? `https://${raw}` : raw
  if (!/^https?:\/\//i.test(full) || /\s/.test(full) || !URL.canParse(full)) return null
  const u = new URL(full)
  // Un usuario o una clave en la dirección suelen ser un disfraz de otro sitio, y main tampoco la abriría
  return u.hostname && !u.username && !u.password && u.href.length <= 4000 ? u.href : null
}

/** Direcciones escritas en un texto, sin la puntuación que las rodea y sin repetir. */
export function linksIn(text: string): string[] {
  const found = text.match(/(?:https?:\/\/|www\.)[^\s<>"«»“”]+/gi) ?? []
  return [...new Set(found.map(s => webLink(s.replace(/[.,;:!?)\]}'’]+$/, ''))).filter(l => l !== null))]
}
