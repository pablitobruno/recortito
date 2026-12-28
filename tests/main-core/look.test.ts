import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ nativeTheme: {}, systemPreferences: {}, screen: {}, BrowserWindow: class {}, app: {} }))
const { accentFor, contrast, derivePalette, parsePalette, supportsMaterials } = await import('../../src/main/app/look')
const { clampBounds } = await import('../../src/main/app/full')
const { pinSize } = await import('../../src/main/app/pins')
const { parseLayout } = await import('../../src/main/platform/fake')

describe('aspecto', () => {
  it('lee la paleta de acento del registro', () => {
    const reg = '\r\n    AccentPalette    REG_BINARY    99EBFF004CC2FF000091F8000078D4000067C000003E9200001A6800F7630C00\r\n'
    expect(parsePalette(reg)).toMatchObject({ light3: '#99ebff', light2: '#4cc2ff', base: '#0078d4', dark1: '#0067c0', dark3: '#001a68' })
    expect(parsePalette('ERROR: no existe')).toBeNull()
  })
  it('usa los tonos de WinUI y siempre se lee', () => {
    const blue = parsePalette('REG_BINARY    99EBFF004CC2FF000091F8000078D4000067C000003E9200001A6800F7630C00')!
    expect(accentFor(blue, false)).toEqual({ fill: '#0067c0', text: '#003e92', on: '#ffffff' })
    expect(accentFor(blue, true)).toEqual({ fill: '#4cc2ff', text: '#99ebff', on: '#000000' })
    for (const base of ['#ffff00', '#000000', '#ffffff', '#107c10', '#ff8c00', '#7f7f7f']) for (const dark of [true, false]) {
      const a = accentFor(derivePalette(base), dark)
      expect(contrast(a.fill, a.on)).toBeGreaterThanOrEqual(4.5)
      expect(contrast(a.text, dark ? '#202020' : '#f3f3f3')).toBeGreaterThanOrEqual(4.5)
    }
  })
  it('en macOS los botones llevan el mismo color en claro y oscuro, y también se lee', () => {
    for (const base of ['#007aff', '#ffff00', '#000000', '#ffffff', '#ff9500', '#8e8e93']) for (const dark of [true, false]) {
      const a = accentFor(derivePalette(base), dark, true)
      expect(a.fill).toBe(accentFor(derivePalette(base), !dark, true).fill)
      expect(contrast(a.fill, a.on)).toBeGreaterThanOrEqual(4.5)
      expect(contrast(a.text, dark ? '#202020' : '#f3f3f3')).toBeGreaterThanOrEqual(4.5)
    }
  })
  it('solo usa materiales desde la compilación 22621', () => {
    expect(['10.0.19045', '10.0.22000', '10.0.22621', '10.0.26300'].map(r => supportsMaterials('win32', r))).toEqual([false, false, true, true])
    expect(supportsMaterials('darwin', '25.0.99999')).toBe(false)
  })
})

describe('ventanas', () => {
  const area = [{ x: 0, y: 0, w: 1536, h: 912 }, { x: 1536, y: 0, w: 1920, h: 1032 }]
  it('recupera la posición guardada y la corrige si el monitor ya no está', () => {
    expect(clampBounds(null, area)).toEqual({ x: 218, y: 96, w: 1100, h: 720 })
    expect(clampBounds({ x: 1700, y: 50, w: 900, h: 600 }, area)).toEqual({ x: 1700, y: 50, w: 900, h: 600 })
    expect(clampBounds({ x: 1700, y: 50, w: 900, h: 600 }, [area[0]!])).toEqual({ x: 318, y: 156, w: 900, h: 600 })
    expect(clampBounds({ x: 10, y: 5000, w: 9000, h: 9000 }, [area[0]!])).toEqual({ x: 0, y: 0, w: 1536, h: 912 })
  })
  it('mide la fijada para que quede píxel a píxel', () => {
    expect(pinSize({ width: 400, height: 300 }, 1.25, 1)).toEqual({ width: 320, height: 240 })
    expect(pinSize({ width: 401, height: 1 }, 1.25, 1)).toEqual({ width: 321, height: 1 })
    expect(pinSize({ width: 400, height: 300 }, 1, .5)).toEqual({ width: 200, height: 150 })
  })
  it('lee las pantallas inventadas', () => {
    expect(parseLayout('1')).toEqual([])
    expect(parseLayout('1920x1200@1.25, 2560x1440')).toEqual([{ w: 1920, h: 1200, scale: 1.25 }, { w: 2560, h: 1440, scale: 1 }])
  })
})
