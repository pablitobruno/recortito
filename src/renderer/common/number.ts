/** Número escrito a mano: acepta coma o punto decimal y espacios. null si no es un número. */
export function parseNumber(text: string): number | null {
  const t = text.replace(/\s/g, '').replace(',', '.')
  return /^[+-]?(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : null
}
