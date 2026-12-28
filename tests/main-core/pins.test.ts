import { describe, expect, it, vi } from 'vitest'
import { pinSize, snap, wholeStep } from '../../src/main/app/pins'

vi.mock('electron', () => ({ Menu: {}, screen: {} }))

describe('captura fijada', () => {
  it('mide lo necesario para que un píxel sea un píxel', () => {
    expect(pinSize({ width: 600, height: 401 }, 1.25, 1)).toEqual({ width: 480, height: 321 })
    expect(pinSize({ width: 600, height: 400 }, 1, .5)).toEqual({ width: 300, height: 200 })
    expect(pinSize({ width: 1, height: 1 }, 2, .1)).toEqual({ width: 1, height: 1 })
  })
  it('se mueve por píxeles enteros', () => {
    expect([1, 1.25, 1.5, 1.75, 2, 2.25].map(wholeStep)).toEqual([1, 4, 2, 4, 1, 4])
    expect([snap(301, 4), snap(-303, 4)]).toEqual([300, -304])
  })
})
