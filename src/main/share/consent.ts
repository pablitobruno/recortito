import type { SettingsStore, Shell } from '../contracts'

export interface Destination { id: string; name: string; /** Servidor que recibe los datos. */ server: string; notice: string }

export type Consent = ReturnType<typeof createConsent>

/** Permiso por destino. Se guarda en share.accepted y Ajustes lo puede retirar. */
export function createConsent({ settings, ask }: { settings: SettingsStore; ask: Shell['ask'] }) {
  const given = (id: string): boolean => settings.get().share.accepted.includes(id)
  const grant = (id: string): void => {
    const { accepted } = settings.get().share
    if (!accepted.includes(id)) settings.set({ share: { accepted: [...accepted, id] } })
  }
  return {
    given,
    /** Para cuando el permiso se dio en una pantalla que ya mostraba quién recibe la imagen. */
    grant,
    /** Pregunta la primera vez. false = el usuario dijo que no. */
    async request(d: Destination, what: { title: string; send: string; button: string }): Promise<boolean> {
      if (given(d.id)) return true
      const choice = await ask({
        title: what.title,
        message: `¿${what.send} a ${d.name}?`,
        detail: `Se envía a ${d.server}.\n\n${d.notice}\n\nSolo se pregunta la primera vez que usás este destino.`,
        buttons: [what.button, 'Cancelar'], cancel: 1
      })
      if (choice !== 0) return false
      grant(d.id)
      return true
    }
  }
}
