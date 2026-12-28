/** La hora, para que «hace 5 min» siga siendo cierto. Una sola para toda la ventana. */
class Clock {
  now = $state(Date.now())
  constructor() {
    const tick = (): void => { if (!document.hidden) this.now = Date.now() }
    setInterval(tick, 60_000)
    // Escondida no se actualiza: se pone al día al volver
    document.addEventListener('visibilitychange', tick)
  }
}
export const clock = new Clock()
