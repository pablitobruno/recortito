const fold = (s: string): string => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

/** Búsqueda al escribir de menús y listas: junta letras seguidas y, si se repite una, recorre las que empiezan con ella. */
export function createTypeahead(timeout = 600): (char: string, labels: readonly string[], current: number, now?: number) => number {
  let typed = '', last = 0
  return (char, labels, current, now = Date.now()) => {
    typed = now - last > timeout ? fold(char) : typed + fold(char)
    last = now
    const same = [...typed].every(c => c === typed[0])
    const query = same ? typed[0]! : typed
    // Repetir la letra avanza; seguir escribiendo una palabra puede quedarse en la opción actual.
    const from = same ? current + 1 : Math.max(current, 0)
    for (let i = 0; i < labels.length; i++) {
      const at = (from + i) % labels.length
      if (fold(labels[at]!).startsWith(query)) return at
    }
    return -1
  }
}
