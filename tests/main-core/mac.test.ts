import { describe, expect, it, vi } from 'vitest'
import type { MenuItemConstructorOptions } from 'electron'

/** Un menú mínimo: lo que se le pide a Electron es buscar un ítem y atenuarlo. */
const live = vi.hoisted(() => ({ items: new Map<string, { enabled: boolean; accelerator?: string }>(), on: {} as Record<string, () => void> }))
vi.mock('electron', () => ({
  app: { on: (name: string, fn: () => void) => { live.on[name] = fn } },
  Menu: {
    buildFromTemplate: (t: MenuItemConstructorOptions[]) => new Map(t.flatMap(m => m.submenu as MenuItemConstructorOptions[]).filter(i => i.id ?? i.label).map(i => [i.id ?? i.label!, { enabled: true, accelerator: i.accelerator }])),
    setApplicationMenu: (m: typeof live.items) => { live.items = m }, getApplicationMenu: () => ({ getMenuItemById: (id: string) => live.items.get(id) ?? null })
  }, Tray: class {}, nativeImage: {}, nativeTheme: {}
}))
const { createMacMenu, macMenu } = await import('../../src/main/app/menu')
const { createDock } = await import('../../src/main/app/dock')
const { readSymbols, symbolNames } = await import('../../src/main/app/symbols')
const { icons } = await import('../../src/renderer/common/icons')

describe('menú de macOS', () => {
  const fn = () => vi.fn()
  const capture = { lite: fn(), directRegion: fn(), directWindow: fn(), directFullscreen: fn(), lastRegion: fn(), text: fn(), color: fn() }
  const a = { capture, settings: fn(), checkUpdates: null, news: fn(), website: null, command: vi.fn(), close: fn(), edit: vi.fn() }
  const menu = macMenu('Recortito', a)
  const items = menu.flatMap(m => m.submenu as MenuItemConstructorOptions[])
  const item = (label: string): MenuItemConstructorOptions => items.find(i => i.label === label)!
  const click = (label: string, win?: object): void => (item(label).click as unknown as (i: null, w?: object) => void)(null, win)

  it('trae los menús de siempre, en castellano y sin atajos repetidos', () => {
    expect(menu.map(m => m.label)).toEqual(['Recortito', 'Archivo', 'Edición', 'Captura', 'Visualización', 'Ventana', 'Ayuda'])
    for (const i of items) expect(i.type === 'separator' || !!i.label).toBe(true)
    const keys = items.flatMap(i => i.accelerator ?? [])
    expect(new Set(keys).size).toBe(keys.length)
    expect(item('Configuración…').accelerator).toBe('Command+,')
    // Pegar, copiar y cortar en los campos de texto dependen de estos
    expect(items.map(i => i.role)).toEqual(expect.arrayContaining(['cut', 'copy', 'paste', 'hide', 'quit', 'minimize', 'togglefullscreen']))
  })
  it('abre la ventana solo para lo que tiene sentido sin ella', () => {
    click('Abrir imagen…'); click('Guardar')
    expect(a.command.mock.calls).toEqual([['open', true], ['save', false]])
    const win = {}
    click('Deshacer', win)
    expect(a.edit).toHaveBeenCalledWith('undo', win)
    // Sin ventana propia: un cuadro del sistema, como el de guardar
    click('Seleccionar todo')
    expect(a.edit).toHaveBeenLastCalledWith('select-all', undefined)
  })
  it('esconde lo que no está disponible', () => {
    expect(item('Buscar actualizaciones…')).toBeUndefined()
    expect(item('Página de Recortito')).toBeUndefined()
  })
})

describe('estado del menú de macOS', () => {
  const none = (): void => {}
  const capture = { lite: none, directRegion: none, directWindow: none, directFullscreen: none, lastRegion: none, text: none, color: none }
  it('atenúa lo que no se puede, sin quitarles las teclas a las demás ventanas', () => {
    let focused = true
    const on = (): string[] => ['save', 'save-as', 'undo', 'redo', 'sidebar'].filter(id => live.items.get(id)!.enabled)
    const menu = createMacMenu('Recortito', () => focused, { capture, settings: none, checkUpdates: null, news: none, website: null, command: none, close: none, edit: none })
    expect(on()).toEqual(['sidebar'])
    menu.can({ save: true, undo: true, redo: false })
    expect(on()).toEqual(['save', 'save-as', 'undo', 'sidebar'])
    menu.keys([{ id: 'lite', accelerator: 'Command+Shift+1', state: 'ok' } as never])
    expect(live.items.get('Capturar')!.accelerator).toBe('Command+Shift+1')
    expect(on()).toEqual(['save', 'save-as', 'undo', 'sidebar'])
    focused = false
    live.on['browser-window-blur']!()
    expect(on()).toEqual(['undo', 'redo'])
  })
})

describe('ícono del Dock', () => {
  it('no se oculta antes de que Electron lo permita, y volver a abrir lo cancela', () => {
    vi.useFakeTimers()
    try {
      const did: string[] = [], dock = createDock({ show: async () => { did.push('mostrar') }, hide: () => { did.push('ocultar') }, isVisible: () => false })
      dock.show(); dock.show()
      dock.hide()
      vi.advanceTimersByTime(900)
      expect(did).toEqual(['mostrar'])
      dock.show()
      vi.advanceTimersByTime(5000)
      expect(did).toEqual(['mostrar'])
      dock.hide()
      vi.advanceTimersByTime(1)
      expect(did).toEqual(['mostrar', 'ocultar'])
      dock.show()
      expect(did).toEqual(['mostrar', 'ocultar', 'mostrar'])
    } finally { vi.useRealTimers() }
  })
  it('en Windows no hace nada', () => { const d = createDock(undefined); d.show(); d.hide() })
})

describe('símbolos de macOS', () => {
  it('hay uno para cada ícono de la app', () => { expect(Object.keys(icons).filter(k => !(k in symbolNames))).toEqual([]); expect(Object.keys(symbolNames).filter(k => !(k in icons))).toEqual([]) })
  it('mide contra el círculo, sin depender de la escala, y saltea los que el sistema no tiene', () => {
    for (const scale of [1, 2]) {
      const got = readSymbols(name => ({ isEmpty: () => name === 'timer', getSize: () => ({ width: (name === 'display' ? 66 : 55) * scale, height: 55 * scale }), toDataURL: () => 'data:image/png;base64,AA==' }))
      expect(got.monitor).toEqual({ w: 1.2, h: 1, url: 'data:image/png;base64,AA==' })
      expect(got).not.toHaveProperty('timer')
      expect(Object.keys(got)).toHaveLength(Object.keys(symbolNames).length - 1)
    }
  })
  it('sin símbolos quedan los dibujos propios', () => { expect(readSymbols(() => ({ isEmpty: () => true, getSize: () => ({ width: 0, height: 0 }), toDataURL: () => '' }))).toEqual({}) })
})
