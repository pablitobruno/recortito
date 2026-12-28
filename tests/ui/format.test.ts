import { describe, expect, it } from 'vitest'
import { acceleratorText, ariaShortcut, dayLabel, expiry, fileSize, relativeDate } from '../../src/renderer/common/format'

const at = (y: number, m: number, d: number, h = 0, min = 0): number => new Date(y, m - 1, d, h, min).getTime()
const now = at(2026, 12, 23, 15, 0) // miércoles

describe('fechas', () => {
  it.each([
    [now - 5_000, 'recién'], [now - 5 * 60_000, 'hace 5 min'], [now - 59.9 * 60_000, 'hace 59 min'], [at(2026, 12, 23, 13), 'hace 2 h'], [at(2026, 12, 23, 1, 5), 'hoy, 01:05'],
    [at(2026, 12, 22, 23, 59), 'ayer, 23:59'], [at(2026, 12, 21, 9, 30), 'lunes, 09:30'], [at(2026, 12, 17, 8), 'jueves, 08:00'], [at(2026, 12, 16, 8), '16 dic'], [at(2025, 3, 2), '2 mar 2025']
  ])('%d → %s', (t, text) => expect(relativeDate(t, now)).toBe(text))
  it('pasada la medianoche, hace pocos minutos sigue siendo hace pocos minutos', () => expect(relativeDate(at(2026, 12, 22, 23, 50), at(2026, 12, 23, 0, 10))).toBe('hace 20 min'))
  it('agrupa por día', () => {
    expect(dayLabel(at(2026, 12, 23), now)).toBe('Hoy')
    expect(dayLabel(at(2026, 12, 22, 23), now)).toBe('Ayer')
    expect(dayLabel(at(2026, 12, 19), now)).toBe('Sábado')
    expect(dayLabel(at(2026, 11, 2), now)).toBe('2 nov')
  })
  it('vencimientos', () => {
    expect(expiry(now - 1, now)).toBe('vencido')
    expect(expiry(now + 10_000, now)).toBe('vence en 1 minuto')
    expect(expiry(now + 3_600_000, now)).toBe('vence en 1 hora')
    expect(expiry(now + 3 * 86_400_000, now)).toBe('vence en 3 días')
  })
})

it.each([[0, '0 bytes'], [1, '1 byte'], [1024, '1 KB'], [1_300_000, '1,2 MB'], [1024 * 1024 - 1, '1 MB'], [5 * 1024 ** 3, '5 GB']])('tamaño %d → %s', (n, text) => expect(fileSize(n)).toBe(text))

describe('nombres de atajos', () => {
  it.each([
    ['PrintScreen', 'Impr Pant'], ['Control+Shift+PrintScreen', 'Ctrl + Mayús + Impr Pant'], ['Shift+Control+1', 'Ctrl + Mayús + 1'], ['Super+Shift+s', 'Win + Mayús + S'],
    ['Alt+Up', 'Alt + Flecha arriba'], ['CommandOrControl+num5', 'Ctrl + Num 5'], ['R', 'R'], ['Control+,', 'Ctrl + ,']
  ])('Windows: %s → %s', (a, text) => expect(acceleratorText(a, 'win32')).toBe(text))
  it.each([['Command+Shift+1', '⇧⌘1'], ['Control+Alt+Command+Up', '⌃⌥⌘↑'], ['CommandOrControl+S', '⌘S'], ['F6', 'F6']])('macOS: %s → %s', (a, text) => expect(acceleratorText(a, 'darwin')).toBe(text))
  it('aria', () => expect(ariaShortcut('Control+Shift+Up', 'win32')).toBe('Control+Shift+ArrowUp'))
})
