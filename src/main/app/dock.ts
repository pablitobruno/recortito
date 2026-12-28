export interface DockService { show(): void; hide(): void }

/** Electron ignora hide() durante el segundo que sigue a show(): sin esperar, el ícono quedaría sin ventana. */
const QUIET_MS = 1100

/** El ícono del Dock acompaña a la ventana Completa. En Windows `dock` no existe y no hace nada. */
export function createDock(dock: Pick<Electron.Dock, 'show' | 'hide' | 'isVisible'> | undefined): DockService {
  let on = dock?.isVisible() ?? false, last = 0
  let timer: NodeJS.Timeout | undefined
  return {
    show() {
      clearTimeout(timer)
      // Repetirlo con la app activa le saca el foco por un instante
      if (!dock || on) return
      on = true
      last = Date.now()
      void dock.show()
    },
    hide() {
      clearTimeout(timer)
      if (!dock || !on) return
      timer = setTimeout(() => { on = false; dock.hide() }, Math.max(0, last + QUIET_MS - Date.now()))
    }
  }
}
