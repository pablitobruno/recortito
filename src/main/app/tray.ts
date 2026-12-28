import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { Menu, Tray, nativeImage, nativeTheme, type MenuItemConstructorOptions } from 'electron'
import type { HotkeyId, HotkeyStatus } from '../../shared/types'

/** La animación del menú y el globo con el nombre tardan en irse; sin esta pausa salen en la foto. */
const MENU_MS = 250

export interface TrayActions { capture: Record<Exclude<HotkeyId, 'full'>, () => void>; openFull(): void; settings(): void; checkUpdates: (() => void) | null; quit(): void }

function shown(hotkeys: HotkeyStatus[], id: HotkeyId): Partial<MenuItemConstructorOptions> {
  const s = hotkeys.find(h => h.id === id)
  // Solo se muestra el atajo que funciona de verdad; registrarlo ya lo hizo hotkeys.ts
  return s?.state === 'ok' && s.accelerator ? { accelerator: s.accelerator, registerAccelerator: false } : {}
}

/** Las formas de capturar, para el menú de la bandeja y el de la barra de macOS. */
export function captureItems(actions: Pick<TrayActions, 'capture'>, hotkeys: HotkeyStatus[] = []): MenuItemConstructorOptions[] {
  const shot = (label: string, id: Exclude<HotkeyId, 'full'>): MenuItemConstructorOptions =>
    ({ label, ...shown(hotkeys, id), click: () => setTimeout(actions.capture[id], MENU_MS) })
  return [
    shot('Capturar', 'lite'),
    { type: 'separator' },
    shot('Capturar región', 'directRegion'), shot('Capturar ventana activa', 'directWindow'), shot('Capturar pantalla completa', 'directFullscreen'),
    shot('Repetir última región', 'lastRegion'), shot('Copiar texto de la pantalla', 'text'), shot('Tomar un color', 'color')
  ]
}

export function trayMenu(actions: TrayActions, hotkeys: HotkeyStatus[]): MenuItemConstructorOptions[] {
  return [
    ...captureItems(actions, hotkeys),
    { type: 'separator' },
    { label: 'Abrir Recortito', ...shown(hotkeys, 'full'), click: () => actions.openFull() },
    { label: 'Configuración', click: () => actions.settings() },
    ...(actions.checkUpdates ? [{ label: 'Buscar actualizaciones', click: actions.checkUpdates }] : []),
    { type: 'separator' },
    { label: 'Salir', click: () => actions.quit() }
  ]
}

/** El ícono claro es para la barra de tareas oscura y viceversa. */
function icon(dir: string): Electron.NativeImage {
  const mac = process.platform === 'darwin'
  const names = mac ? ['trayTemplate.png'] : [nativeTheme.shouldUseDarkColorsForSystemIntegratedUI ? 'tray-dark.ico' : 'tray-light.ico', 'tray.ico']
  const file = names.map(n => join(dir, n)).find(f => existsSync(f))
  if (!file) throw new Error(`Falta el ícono de la bandeja en ${dir}. Volvé a instalar la app.`)
  const img = nativeImage.createFromPath(file)
  if (mac) img.setTemplateImage(true)
  return img
}

export interface TrayService { update(hotkeys: HotkeyStatus[]): void; destroy(): void }

export function createTray({ icons, actions }: { icons: string; actions: TrayActions }): TrayService {
  const tray = new Tray(icon(icons))
  let menu = Menu.buildFromTemplate(trayMenu(actions, []))
  tray.setToolTip('Recortito')
  tray.on('click', () => setTimeout(actions.capture.lite, MENU_MS))
  // setContextMenu haría que en macOS el clic izquierdo también abra el menú
  tray.on('right-click', () => tray.popUpContextMenu(menu))
  const theme = (): void => tray.setImage(icon(icons))
  if (process.platform === 'win32') nativeTheme.on('updated', theme)
  return {
    update(hotkeys) { menu = Menu.buildFromTemplate(trayMenu(actions, hotkeys)) },
    destroy() { nativeTheme.off('updated', theme); tray.destroy() }
  }
}
