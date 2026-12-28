import { dialog } from 'electron'
import type { SettingsStore, Shell } from '../contracts'
import type { FullWindow } from './full'
import type { Pins } from './pins'
import type { Toast } from './toast'

export function createShell({ full, pins, toast, settings }: {
  full: FullWindow
  pins: Pins
  toast: Toast
  settings: Pick<SettingsStore, 'get'>
}): Shell {
  return {
    openFull: go => full.open(go),
    toast(data) {
      // Los avisos se pueden apagar, pero un error siempre se muestra: si no, parecería que la captura salió bien.
      // Tampoco se calla un enlace de borrado que no quedó en ningún otro lado
      if (settings.get().ui.toast || data.kind === 'error' || data.deleteUrl) toast.show(data)
      else if (toast.current()?.kind === 'progress') toast.close()
    },
    pin: (px, scaleFactor, at) => pins.add(px, scaleFactor, at),
    async ask({ title, message, detail, buttons, cancel }) {
      const opts = { type: 'question' as const, title, message, ...(detail ? { detail } : {}), buttons, cancelId: cancel, defaultId: 0, noLink: true }
      const parent = full.window()
      const { response } = parent?.isVisible() ? await dialog.showMessageBox(parent, opts) : await dialog.showMessageBox(opts)
      return response
    }
  }
}
