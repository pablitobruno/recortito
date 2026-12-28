import { expect, it } from 'vitest'
import type { AppState, StateStore } from '../../src/main/app/state'
import { createUpdateNotice } from '../../src/main/app/update-notice'
import type { UpdateMode } from '../../src/shared/types'

function setup(mode: UpdateMode = 'notify') {
  const data = { toldUpdate: null } as unknown as AppState, titles: string[] = [], now = { busy: false }
  const state: StateStore = { get: () => data, set: p => { Object.assign(data, p) } }
  return { titles, now, tell: createUpdateNotice({ mode: () => mode, busy: () => now.busy, state, toast: { show: d => { titles.push(d.title) } } }) }
}

it('avisa una sola vez por versión', () => {
  const { tell, titles } = setup()
  tell({ s: 'checking' })
  for (const version of ['0.3.0', '0.3.0', '0.4.0']) tell({ s: 'available', version })
  expect(titles).toEqual(['Hay una versión nueva: 0.3.0', 'Hay una versión nueva: 0.4.0'])
})
it('durante una captura espera a la próxima búsqueda', () => {
  const { tell, titles, now } = setup()
  now.busy = true
  tell({ s: 'available', version: '0.3.0' })
  expect(titles).toEqual([])
  now.busy = false
  tell({ s: 'available', version: '0.3.0' })
  expect(titles).toHaveLength(1)
})
it('si se actualiza sola, no molesta', () => {
  const { tell, titles } = setup('auto')
  tell({ s: 'available', version: '0.3.0' })
  expect(titles).toEqual([])
})
