import { Menu, app, type MenuItemConstructorOptions } from 'electron'
import type { FullCommand, HotkeyStatus, MenuCan } from '../../shared/types'
import { captureItems, type TrayActions } from './tray'

type Focused = Electron.BaseWindow | undefined
export interface MacMenuActions extends Omit<TrayActions, 'quit' | 'openFull'> {
  /** Lo hace la ventana Completa. `open`: si no está a la vista, primero se abre. */
  command(what: FullCommand, open: boolean): void
  news(): void
  website: (() => void) | null
  /** Cierra la ventana que tiene el foco. */
  close(): void
  /** Donde esté el foco: en la imagen, en un campo de texto o en un cuadro del sistema. */
  edit(what: 'undo' | 'redo' | 'select-all', win: Focused): void
}

/**
 * Menú de la barra de macOS, con el orden y los atajos de las guías de Apple. Los nombres van escritos porque Electron pone los suyos en inglés.
 * Las teclas llegan primero a la página: el menú actúa solo si ella no las usó.
 */
export function macMenu(name: string, a: MacMenuActions, hotkeys: HotkeyStatus[] = []): MenuItemConstructorOptions[] {
  const line: MenuItemConstructorOptions = { type: 'separator' }
  const item = (label: string, what: FullCommand, accelerator: string, open = false): MenuItemConstructorOptions => ({ id: what, label, accelerator, click: () => a.command(what, open) })
  const edit = (label: string, what: 'undo' | 'redo' | 'select-all', accelerator: string): MenuItemConstructorOptions => ({ id: what, label, accelerator, click: (_, win) => a.edit(what, win) })
  return [
    { label: name, submenu: [
      { role: 'about', label: `Acerca de ${name}` },
      ...(a.checkUpdates ? [{ label: 'Buscar actualizaciones…', click: a.checkUpdates }] : []),
      line, { label: 'Configuración…', accelerator: 'Command+,', click: a.settings },
      line, { role: 'services', label: 'Servicios' },
      line, { role: 'hide', label: `Ocultar ${name}` }, { role: 'hideOthers', label: 'Ocultar otros' }, { role: 'unhide', label: 'Mostrar todo' },
      line, { role: 'quit', label: `Salir de ${name}` }
    ] },
    { label: 'Archivo', submenu: [
      item('Nueva captura', 'new', 'Command+N', true), item('Abrir imagen…', 'open', 'Command+O', true),
      line, item('Guardar', 'save', 'Command+S'), item('Guardar como…', 'save-as', 'Shift+Command+S'),
      line, { label: 'Cerrar ventana', accelerator: 'Command+W', click: a.close }
    ] },
    { label: 'Edición', submenu: [
      edit('Deshacer', 'undo', 'Command+Z'), edit('Rehacer', 'redo', 'Shift+Command+Z'),
      line, { role: 'cut', label: 'Cortar' }, { role: 'copy', label: 'Copiar' }, { role: 'paste', label: 'Pegar' }, edit('Seleccionar todo', 'select-all', 'Command+A'),
      line, item('Buscar capturas', 'find', 'Command+F', true)
    ] },
    { label: 'Captura', submenu: captureItems(a, hotkeys) },
    { label: 'Visualización', submenu: [
      item('Mostrar u ocultar la barra lateral', 'sidebar', 'Control+Command+S'),
      line, { role: 'togglefullscreen', label: 'Pantalla completa' }
    ] },
    { role: 'window', label: 'Ventana', submenu: [{ role: 'minimize', label: 'Minimizar' }, { role: 'zoom', label: 'Zoom' }, line, { role: 'front', label: 'Traer todo al frente' }] },
    { role: 'help', label: 'Ayuda', submenu: [
      { label: 'Novedades', click: a.news }, ...(a.website ? [{ label: `Página de ${name}`, click: a.website }] : [])
    ] }
  ]
}

export interface MacMenu {
  keys(hotkeys: HotkeyStatus[]): void
  can(what: MenuCan): void
}

/** Lo mantiene al día: los atajos globales, y qué se puede hacer con la ventana Completa. `focused`: si ella tiene el foco. */
export function createMacMenu(name: string, focused: () => boolean, a: MacMenuActions): MacMenu {
  let state: MenuCan = { save: false, undo: false, redo: false }
  function refresh(): void {
    const menu = Menu.getApplicationMenu(), here = focused()
    const set = (id: FullCommand, on: boolean): void => { const i = menu?.getMenuItemById(id); if (i) i.enabled = on }
    set('save', here && state.save)
    set('save-as', here && state.save)
    // Un ítem atenuado se queda con la tecla: en las demás ventanas tiene que seguir andando para los campos de texto
    set('undo', !here || state.undo)
    set('redo', !here || state.redo)
    set('sidebar', here)
  }
  function draw(hotkeys: HotkeyStatus[]): void {
    Menu.setApplicationMenu(Menu.buildFromTemplate(macMenu(name, a, hotkeys)))
    refresh()
  }
  draw([])
  app.on('browser-window-focus', refresh)
  app.on('browser-window-blur', refresh)
  return { keys: draw, can(what) { state = what; refresh() } }
}
