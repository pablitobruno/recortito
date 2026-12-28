import { writeFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Doc, Obj, Tool } from '../../src/shared/doc'
import { launch, type Bench } from './launch'

// Electron real, con ventana fuera de la pantalla e imágenes sintéticas.
const shots = process.env.SHOTS
let b: Bench

const shot = async (name: string): Promise<void> => {
  if (!shots) return
  await settle()
  await b.page.screenshot({ path: `${shots}/${name}.png` })
}
const settle = (): Promise<void> => b.page.evaluate(() => new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r()))))
const open = (w = 1000, h = 700, options = {}): Promise<void> => b.page.evaluate(([w, h, o]) => h_open(w, h, o), [w, h, options] as const)
const doc = (): Promise<Doc> => b.page.evaluate(() => h.stage.doc)
const last = async (): Promise<Obj> => (await doc()).objs.at(-1)!
const tool = (t: Tool): Promise<void> => b.page.evaluate(t => h.stage.setTool(t), t)
const at = (x: number, y: number): Promise<{ x: number; y: number }> => b.page.evaluate(([x, y]) => h.at(x, y), [x, y] as const)
const drag = async (x0: number, y0: number, x1: number, y1: number, keys: string[] = []): Promise<void> => {
  const p = await at(x0, y0), q = await at(x1, y1)
  await b.page.mouse.move(p.x, p.y)
  await b.page.mouse.down()
  for (const k of keys) await b.page.keyboard.down(k)
  await b.page.mouse.move(q.x, q.y, { steps: 6 })
  await b.page.mouse.up()
  for (const k of keys) await b.page.keyboard.up(k)
}
const click = async (x: number, y: number, options = {}): Promise<void> => { const p = await at(x, y); await b.page.mouse.click(p.x, p.y, options) }
const key = (k: string): Promise<void> => b.page.keyboard.press(k)
declare const h_open: (w: number, h: number, o: object) => Promise<void>

beforeAll(async () => {
  b = await launch(1)
  await b.page.evaluate(() => {
    Object.assign(window, { h_open: (w: number, hh: number, o: object) => h.open(h.synthetic(w, hh), o) })
  })
}, 60_000)
afterAll(async () => { await b?.close() })

describe('exportar', () => {
  it('sin anotaciones devuelve los mismos bytes, con mosaicos y en los cuatro giros', async () => {
    const r = await b.page.evaluate(async () => {
      const out: string[] = []
      for (const [w, hh] of [[317, 211], [301, 4500], [8300, 90]] as const) {
        const px = h.noise(w, hh)
        for (const turns of [0, 1, 2, 3] as const) {
          const f = await h.flat({ ...h.newDoc(w, hh), turns }, px)
          let bad = 0
          for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) {
            const [u, v] = turns === 0 ? [x, y] : turns === 1 ? [hh - 1 - y, x] : turns === 2 ? [w - 1 - x, hh - 1 - y] : [y, w - 1 - x]
            const i = (y * w + x) * 4, j = (v * f.width + u) * 4
            if (px.data[i] !== f.data[j] || px.data[i + 1] !== f.data[j + 1] || px.data[i + 2] !== f.data[j + 2] || f.data[j + 3] !== 255) bad++
          }
          out.push(`${w}x${hh} giro ${turns}: ${bad}`)
        }
      }
      return out
    })
    expect(r.filter(s => !s.endsWith(': 0'))).toEqual([])
  })
  it('el recorte y la escala dan el tamaño pedido', async () => {
    const r = await b.page.evaluate(async () => {
      const px = h.noise(300, 200), f = await h.flat({ ...h.newDoc(300, 200), crop: { x: 50, y: 20, w: 100, h: 60 }, turns: 1, scale: 0.5 }, px)
      const c = await h.flat({ ...h.newDoc(300, 200), crop: { x: 50, y: 20, w: 100, h: 60 } }, px)
      return [f.width, f.height, c.width, c.height, c.data[0] === px.data[(20 * 300 + 50) * 4]]
    })
    expect(r).toEqual([30, 50, 100, 60, true])
  })
  it('avisa con un texto claro si la imagen no entra en un canvas', async () => {
    const r = await b.page.evaluate(async () => {
      await h.open(h.synthetic(1000, 700))
      const msg = (f: () => void): string => { try { f(); return '' } catch (e) { return `${(e as Error).name}: ${(e as Error).message}` } }
      return [msg(() => h.stage.setScale(100)), msg(() => h.scene.checkSize(70_000, 10)), h.stage.doc.scale]
    })
    expect(r[0]).toMatch(/^ImageSizeError: La imagen de 100\.000 × 70\.000 píxeles es demasiado grande/)
    expect(r[1]).toMatch(/65\.535/)
    expect(r[2]).toBe(1)
  })
})

describe('ocultar no deja rastro', () => {
  // Prueba fuerte: dos imágenes que solo se parecen en el promedio de cada celda tienen que dar el mismo resultado.
  const run = (mode: string, extra: { turns?: 0 | 1 | 2 | 3; scale?: number; under?: boolean; x?: number }): Promise<{ equal: boolean; averages: boolean; changed: boolean }> =>
    b.page.evaluate(async ([mode, e]) => {
      const w = 260, hh = 180, cell = 12, A = h.noise(w, hh), B = { ...A, data: A.data.slice() }
      const area = { x: 30, y: 24, w: 131, h: 77 }
      // B: mismos píxeles de cada celda, en otro orden. En sólido, además, invertidos: no comparten nada.
      for (let cy = 0; cy < area.h; cy += cell) for (let cx = 0; cx < area.w; cx += cell) {
        const list: number[] = []
        for (let y = cy; y < Math.min(area.h, cy + cell); y++) for (let x = cx; x < Math.min(area.w, cx + cell); x++) list.push(((area.y + y) * w + area.x + x) * 4)
        list.forEach((i, n) => {
          const from = list[(n * 7 + 3) % list.length]!
          const src = list.length % 7 ? from : list[list.length - 1 - n]!
          for (let k = 0; k < 3; k++) B.data[i + k] = mode === 'solid' ? 255 - A.data[i + k]! : A.data[src + k]!
        })
      }
      const objs: Obj[] = [
        ...(e.under ? [{ id: 'u', t: 'rect', color: '#00ff00', fill: '#00ff00', width: 2, x: 40, y: 30, w: 60, h: 40 } as Obj] : []),
        { id: 'r', t: 'redact', mode: mode as 'solid', color: '#1b1b1b80', width: 1, strength: cell, ...area, x: area.x + (e.x ?? 0), w: area.w - (e.x ?? 0) }
      ]
      const d: Doc = { ...h.newDoc(w, hh), objs, turns: e.turns ?? 0, scale: e.scale ?? 1 }
      const fa = await h.flat(d, A), fb = await h.flat(d, B)
      let averages = true
      if (mode === 'pixelate' && !e.turns && !e.scale && !e.under) {
        for (let cy = 0; cy < area.h; cy += cell) for (let cx = 0; cx < area.w; cx += cell) for (let k = 0; k < 3; k++) {
          let s = 0, n = 0
          const seen = new Set<number>()
          for (let y = cy; y < Math.min(area.h, cy + cell); y++) for (let x = cx; x < Math.min(area.w, cx + cell); x++) {
            const i = ((area.y + y) * w + area.x + x) * 4 + k
            s += A.data[i]!
            n++
            seen.add(fa.data[i]!)
          }
          if (seen.size !== 1 || !seen.has(Math.round(s / n))) averages = false
        }
      }
      return { equal: fa.data.every((v, i) => v === fb.data[i]), averages, changed: A.data.some((v, i) => v !== B.data[i]) }
    }, [mode, extra] as const)

  for (const mode of ['solid', 'pixelate', 'blur']) {
    it(`${mode}: directo, girado, escalado y con otro objeto debajo`, async () => {
      const ok = { equal: true, averages: true, changed: true }
      expect(await run(mode, {})).toEqual(ok)
      expect(await run(mode, { turns: 1 })).toEqual(ok)
      expect(await run(mode, { turns: 3, scale: 0.7 })).toEqual(ok)
      expect(await run(mode, { scale: 1.6 })).toEqual(ok)
      if (mode === 'solid') expect(await run(mode, { under: true })).toEqual(ok)
    })
  }
  it('un borde a medio píxel cubre el píxel entero, y también tapa anotaciones', async () => {
    const r = await b.page.evaluate(async () => {
      const px = h.noise(60, 60)
      const d: Doc = { ...h.newDoc(60, 60), objs: [
        { id: 't', t: 'rect', color: '#00ff00', fill: '#00ff00', width: 2, x: 0, y: 0, w: 60, h: 60 },
        { id: 'r', t: 'redact', mode: 'solid', color: '#1b1b1b', width: 1, strength: 9, x: 10.4, y: 10.4, w: 20.2, h: 20.2 }] }
      const f = await h.flat(d, px), p = (x: number, y: number) => [...f.data.slice((y * 60 + x) * 4, (y * 60 + x) * 4 + 3)].join()
      return [p(10, 10), p(30, 30), p(20, 20), p(9, 20), p(31, 20)]
    })
    expect(r).toEqual(['27,27,27', '27,27,27', '27,27,27', '0,255,0', '0,255,0'])
  })
  it('la vista con zoom muestra las mismas celdas que el resultado', async () => {
    await open(1000, 700, { doc: undefined })
    const r = await b.page.evaluate(async () => {
      h.stage.setStyle({ redact: 'pixelate' })
      const objs: Obj[] = [{ id: 'r', t: 'redact', mode: 'pixelate', color: '#000000', width: 1, strength: 14, x: 60, y: 60, w: 280, h: 140 }]
      const d: Doc = { ...h.newDoc(1000, 700), objs, turns: 1 }, flat = await h.flat(d)
      const base = await h.scene.fromPixels(h.px!), out: number[] = []
      for (const scale of [0.6, 1, 2.5]) {
        const c = new OffscreenCanvas(Math.ceil(700 * scale), Math.ceil(1000 * scale)), x = c.getContext('2d', { willReadFrequently: true })!
        h.scene.draw(x, base, d, h.scene.viewAt(d.crop, 1, scale))
        let worst = 0
        for (let cy = 0; cy < 10; cy++) for (let cx = 0; cx < 20; cx++) {
          const ix = 700 - (60 + cy * 14 + 7), iy = 60 + cx * 14 + 7
          const v = x.getImageData(Math.floor(ix * scale), Math.floor(iy * scale), 1, 1).data, j = (iy * 700 + ix) * 4
          for (let k = 0; k < 3; k++) worst = Math.max(worst, Math.abs(v[k]! - flat.data[j + k]!))
        }
        out.push(worst)
      }
      return out
    })
    expect(Math.max(...r)).toBeLessThanOrEqual(1)
  })
})

describe('dibujar con el mouse', () => {
  it('cada herramienta crea su objeto donde se arrastra', async () => {
    await open()
    await tool('rect')
    await drag(100, 100, 300, 220)
    expect(await last()).toMatchObject({ t: 'rect', x: 100, y: 100, w: 200, h: 120, width: 4, color: '#e81123' })
    await key('Escape')
    await drag(620, 60, 680, 200, ['Shift'])
    expect(await last()).toMatchObject({ x: 620, y: 60, w: 140, h: 140 })
    await tool('ellipse')
    await drag(200, 350, 260, 380, ['Alt'])
    expect(await last()).toMatchObject({ t: 'ellipse', x: 140, y: 320, w: 120, h: 60 })
    await tool('arrow')
    await drag(400, 300, 520, 310, ['Shift'])
    expect(await last()).toMatchObject({ t: 'arrow', a: { x: 400, y: 300 }, b: { x: 520, y: 300 } })
    await tool('line')
    await drag(400, 340, 520, 360)
    expect(await last()).toMatchObject({ t: 'line', b: { x: 520, y: 360 } })
    await tool('pen')
    await drag(400, 400, 520, 430)
    expect(await last()).toMatchObject({ t: 'pen' })
    await tool('highlight')
    await drag(60, 78, 330, 80, ['Shift'])
    expect(await last()).toMatchObject({ t: 'highlight', color: '#ffe500', width: 20 })
    await tool('step')
    await click(560, 400)
    await click(560, 460)
    expect(await last()).toMatchObject({ t: 'step', x: 560, y: 460 })
    await tool('stamp')
    await click(640, 420)
    expect(await last()).toMatchObject({ t: 'stamp', kind: 'check', x: 620, y: 400, w: 40, h: 40 })
    await tool('redact')
    await drag(60, 240, 340, 262)
    expect(await last()).toMatchObject({ t: 'redact', mode: 'solid', color: '#1b1b1b' })
    await tool('text')
    await click(420, 520)
    await b.page.keyboard.type('Hola ñandú')
    await key('Escape')
    expect(await last()).toMatchObject({ t: 'text', text: 'Hola ñandú' })
    await tool('callout')
    await drag(700, 600, 820, 520)
    await b.page.keyboard.type('Mirá esto')
    await key('Control+Enter')
    expect(await last()).toMatchObject({ t: 'callout', text: 'Mirá esto', tail: { x: 700, y: 600 } })
    await shot('dibujado')
    const d = await doc()
    expect(d.objs).toHaveLength(13)
    // Un paso por gesto: trece deshacer dejan el documento vacío.
    const n = await b.page.evaluate(() => { let n = 0; while (h.stage.canUndo) { h.stage.undo(); n++ } return n })
    expect(n).toBe(13)
    expect((await doc()).objs).toHaveLength(0)
    expect(await b.page.evaluate(() => h.stage.result().flat)).toBeNull()
    await b.page.evaluate(() => { while (h.stage.canRedo) h.stage.redo() })
    expect(await doc()).toEqual(d)
  })
  it('mover, redimensionar y deshacer se ven en los píxeles', async () => {
    await open()
    await tool('rect')
    await b.page.evaluate(() => h.stage.setStyle({ fill: 'solid', color: '#0000ff' }))
    await drag(650, 420, 700, 460)
    const px = (x: number, y: number): Promise<string> => b.page.evaluate(([x, y]) => { const f = h.scene.toPixels(h.stage.flatten()); return [...f.data.slice((y * f.width + x) * 4, (y * f.width + x) * 4 + 3)].join() }, [x, y] as const)
    const bare = await b.page.evaluate(() => [...h.px!.data.slice((440 * 1000 + 670) * 4, (440 * 1000 + 670) * 4 + 3)].join())
    expect(await px(670, 440)).toBe('0,0,255')
    await tool('select')
    await click(670, 440)
    await drag(670, 440, 770, 480)
    expect(await last()).toMatchObject({ x: 750, y: 460, w: 50, h: 40 })
    expect(await px(670, 440)).toBe(bare)
    expect(await px(770, 480)).toBe('0,0,255')
    await drag(807, 507, 847, 527)
    expect(await last()).toMatchObject({ x: 750, y: 460, w: 90, h: 60 })
    expect(await px(830, 510)).toBe('0,0,255')
    await key('Control+z')
    expect(await px(830, 510)).not.toBe('0,0,255')
    await key('Control+z')
    expect(await px(670, 440)).toBe('0,0,255')
    await key('Control+y')
    expect(await last()).toMatchObject({ x: 750, y: 460, w: 50 })
  })
  it('extremos de flecha y punta del globo', async () => {
    await open()
    await tool('arrow')
    await drag(100, 100, 200, 100)
    await drag(200, 100, 260, 180)
    expect(await last()).toMatchObject({ a: { x: 100, y: 100 }, b: { x: 260, y: 180 } })
    await tool('callout')
    await drag(500, 500, 600, 400)
    await b.page.keyboard.type('Ok')
    await key('Escape')
    await drag(500, 500, 450, 530)
    expect(await last()).toMatchObject({ t: 'callout', tail: { x: 450, y: 530 } })
    expect((await doc()).objs).toHaveLength(2)
  })
})

describe('teclado', () => {
  it('copiar, pegar, duplicar, mover, ordenar y borrar', async () => {
    await open()
    await tool('step')
    await click(100, 100)
    await click(200, 100)
    await tool('select')
    await click(100, 100)
    for (const k of ['Control+c', 'Control+v', 'Control+v', 'Control+d']) await key(k)
    expect((await doc()).objs.map(o => o.t === 'step' && o.x)).toEqual([100, 200, 116, 132, 148])
    for (let i = 0; i < 5; i++) await key('ArrowRight')
    await key('Shift+ArrowDown')
    expect(await last()).toMatchObject({ x: 153, y: 158 })
    await key('Control+z')
    expect(await last()).toMatchObject({ x: 148, y: 148 })
    await key('PageDown')
    expect((await doc()).objs.map(o => o.t === 'step' && o.x)).toEqual([100, 200, 116, 148, 132])
    await key('Control+PageDown')
    expect((await doc()).objs.map(o => o.t === 'step' && o.x)).toEqual([148, 100, 200, 116, 132])
    await key('Delete')
    expect((await doc()).objs).toHaveLength(4)
    await key('Control+a')
    await key('Delete')
    expect((await doc()).objs).toHaveLength(0)
  })
  it('pega lo copiado a la vista aunque la imagen sea chica, y al volver de otro programa ya no', async () => {
    await open()
    await tool('step')
    for (const [x, y] of [[400, 300], [700, 500]] as const) await click(x, y)
    await tool('select')
    await key('Control+a')
    await key('Control+c')
    await open(200, 150)
    await key('Control+v')
    const box = (await doc()).objs.map(o => o.t === 'step' && [o.x - o.r, o.y - o.r] as const)
    expect(box).toHaveLength(2)
    const [x, y] = box[0] as readonly [number, number]
    expect([x >= 0 && x < 20, y >= 0 && y < 20]).toEqual([true, true])
    await b.page.evaluate(() => { window.dispatchEvent(new Event('blur')) })
    await key('Control+v')
    expect((await doc()).objs).toHaveLength(2)
  })
  it('al volver a la ventana los objetos siguen valiendo solo si nadie copió otra cosa', async () => {
    const leave = async (stamps: (number | null)[]): Promise<void> => {
      await b.page.evaluate(async list => {
        h.watchClipboard(async () => list.shift() ?? null)
        window.dispatchEvent(new Event('blur')); window.dispatchEvent(new Event('focus'))
        await new Promise(r => setTimeout(r, 20))
      }, stamps)
    }
    await open()
    await tool('step')
    await click(400, 300)
    // Cortar no escribe en el portapapeles del sistema: si se perdiera, no estaría en ningún lado
    await key('Control+x')
    await leave([7, 7])
    await key('Control+v')
    expect((await doc()).objs).toHaveLength(1)
    await leave([7, 8])
    await key('Control+v')
    expect((await doc()).objs).toHaveLength(1)
    // Sin el número del sistema no se sabe: gana lo de afuera
    await key('Control+c')
    await leave([null, null])
    await key('Control+v')
    expect((await doc()).objs).toHaveLength(1)
  })
  it('Ctrl+C copia el objeto y deja pasar la tecla, para que además se copie la imagen', async () => {
    await open()
    await tool('step')
    await click(100, 100)
    const used = await b.page.evaluate(() => { const e = new KeyboardEvent('keydown', { key: 'c', ctrlKey: true, bubbles: true, cancelable: true }); document.body.dispatchEvent(e); return e.defaultPrevented })
    await key('Control+v')
    expect([used, (await doc()).objs.length]).toEqual([false, 2])
  })
  it('con el foco en una lista valen los atajos, y las letras son de la lista', async () => {
    await open()
    await tool('step')
    await click(100, 100)
    await b.page.evaluate(() => { const s = document.createElement('select'); s.id = 'lista'; s.append(new Option('uno'), new Option('dos')); document.body.append(s); s.focus() })
    await key('f')
    expect(await b.page.evaluate(() => h.stage.tool)).toBe('step')
    await key('Control+z')
    expect((await doc()).objs).toHaveLength(0)
    await b.page.evaluate(() => document.getElementById('lista')!.remove())
  })
  it('selección múltiple con recuadro y Shift, movida junta', async () => {
    await open()
    await tool('step')
    for (const x of [100, 200, 300]) await click(x, 640)
    await tool('select')
    await drag(60, 600, 240, 690)
    expect(await b.page.evaluate(() => h.stage.selection.length)).toBe(2)
    await click(300, 640, { modifiers: [] })
    await b.page.keyboard.down('Shift')
    await click(100, 640)
    await b.page.keyboard.up('Shift')
    expect(await b.page.evaluate(() => h.stage.selection.map(o => o.t === 'step' && o.x))).toEqual([100, 300])
    await drag(100, 640, 100, 600)
    expect((await doc()).objs.map(o => o.t === 'step' && o.y)).toEqual([600, 640, 600])
  })
  it('las letras cambian de herramienta, pero no al escribir en un campo', async () => {
    await open()
    await click(500, 350)
    await key('f')
    expect(await b.page.evaluate(() => h.stage.tool)).toBe('arrow')
    await b.page.evaluate(() => { const i = document.createElement('input'); i.id = 'campo'; document.body.append(i); i.focus() })
    await b.page.keyboard.type('tro')
    await key('Delete')
    expect(await b.page.evaluate(() => [h.stage.tool, (document.getElementById('campo') as HTMLInputElement).value])).toEqual(['arrow', 'tro'])
    await b.page.evaluate(() => document.getElementById('campo')!.remove())
  })
  it('se puede usar sin mouse, y Tab no queda atrapado', async () => {
    await open()
    await b.page.evaluate(() => { for (const id of ['antes', 'despues']) { const i = document.createElement('button'); i.id = id; if (id === 'antes') document.body.prepend(i); else document.body.append(i) } document.getElementById('antes')!.focus() })
    await key('Tab')
    expect(await b.page.evaluate(() => document.activeElement === h.stage.canvas)).toBe(true)
    await shot('foco')
    // Lo que se inserta con el teclado se ajusta al zoom, y en una pantalla chica la imagen no entra al 100 %
    await b.page.evaluate(() => h.stage.zoomTo(1))
    await key('r')
    await key('Enter')
    expect(await last()).toMatchObject({ t: 'rect', w: 120, h: 60 })
    await key('Control+ArrowRight')
    expect(await last()).toMatchObject({ w: 121 })
    await key('v')
    await key('Escape')
    await key('Tab')
    expect(await b.page.evaluate(() => [h.stage.selection.length, document.querySelector('[aria-live]')!.textContent])).toEqual([1, 'Rectángulo, 1 de 1'])
    await key('Tab')
    expect(await b.page.evaluate(() => document.activeElement!.id)).toBe('despues')
    await b.page.evaluate(() => { document.getElementById('antes')!.remove(); document.getElementById('despues')!.remove() })
  })
})

describe('texto', () => {
  it('los atajos no corren mientras se escribe y Escape no llega a la ventana', async () => {
    await open()
    await b.page.evaluate(() => { Object.assign(window, { heard: [] }); addEventListener('keydown', e => (window as never as { heard: string[] }).heard.push(e.key)) })
    await tool('text')
    await click(100, 600)
    await b.page.keyboard.type('vector r')
    await key('Backspace')
    expect(await b.page.evaluate(() => [h.stage.tool, h.stage.isEditingText])).toEqual(['text', true])
    await key('Escape')
    expect(await b.page.evaluate(() => [h.stage.isEditingText, (window as never as { heard: string[] }).heard.length])).toEqual([false, 0])
    expect(await last()).toMatchObject({ text: 'vector ' })
  })
  it('un texto vacío no deja rastro ni paso de deshacer', async () => {
    await open()
    await tool('text')
    await click(100, 600)
    await key('Escape')
    expect(await b.page.evaluate(() => [h.stage.doc.objs.length, h.stage.canUndo])).toEqual([0, false])
  })
  it('volver a editar, deshacer una vez, y ancho fijo que parte renglones', async () => {
    await open()
    await tool('text')
    await drag(100, 560, 260, 600)
    await b.page.keyboard.type('una frase bastante larga para el ancho')
    await key('Escape')
    const one = await last()
    expect(one.t === 'text' && one.w).toBe(160)
    expect(one.t === 'text' && one.h).toBeGreaterThan(70)
    await tool('select')
    await click(150, 575, { clickCount: 2 })
    expect(await b.page.evaluate(() => h.stage.isEditingText)).toBe(true)
    await b.page.keyboard.type('corta')
    await shot('editando')
    await click(900, 650)
    expect(await last()).toMatchObject({ text: 'corta' })
    await key('Control+z')
    expect(await last()).toEqual(one)
  })
  it('los renglones y el ancho de cada uno coinciden con los del campo de texto', async () => {
    const r = await b.page.evaluate(() => {
      const samples = [
        'Una frase bastante larga, con comas; guiones-medios y/o barras para probar los cortes.',
        'https://ejemplo.com/una/ruta/muy/larga?con=parametros&y=mas supercalifragilisticoespialidoso',
        'Áéí ñandú ¿qué? ¡sí! 100 % «comillas» (paréntesis) $ 1.234,50\nsegundo  párrafo con  espacios',
        'cuenta 4581-9034-22 fecha 27/12/2026 C:/Usuarios/ana (a/b) 50%/día x-1 --opción a|b {c}[d] e@f.com',
        'emoji 👩‍👩‍👧 y 日本語テキスト mezclado'
      ]
      const out: { lines: boolean; off: number; what: string }[] = [], bad: string[] = []
      for (const text of samples) for (const size of [13, 20, 37]) for (const { css: font } of h.text.fonts) for (const bold of [false, true]) {
        const o = h.text.fitText({ id: 'x', t: 'text', color: '#000000', width: 1, x: 0, y: 0, w: 260, h: 10, text, size, font, bold }, 0)
        const lines = h.text.layout(o, 0), pad = h.text.padding(o), el = document.createElement('div'), node = document.createTextNode(text)
        Object.assign(el.style, { position: 'absolute', left: '0', top: '0', width: `${o.w - 2 * pad.x + 0.1}px`, font: `${bold ? 700 : 400} ${size}px/${h.text.lineHeight(size)}px ${font}`, whiteSpace: 'pre-wrap', overflowWrap: 'break-word', textRendering: 'geometricPrecision', fontKerning: 'normal' })
        el.append(node)
        document.body.append(el)
        const dom: { text: string; w: number }[] = [], range = document.createRange()
        let top = -1
        for (let i = 0; i < text.length;) {
          const n = text.codePointAt(i)! > 0xffff ? 2 : 1
          range.setStart(node, i)
          range.setEnd(node, i + n)
          const q = [...range.getClientRects()].at(-1)
          if (text[i] !== '\n') {
            const line = q ? Math.round(q.top / (h.text.lineHeight(size))) : top
            if (line !== top && q && q.width > 0) { dom.push({ text: '', w: 0 }); top = line }
            const now = dom.at(-1)!
            now.text += text.slice(i, i + n)
            if (q && text[i] !== ' ') now.w = Math.max(now.w, q.right)
          }
          i += n
        }
        const c = new OffscreenCanvas(1, 1).getContext('2d')!
        h.text.useFont(c, o)
        const same = dom.length === lines.length && dom.every((d, i) => d.text.trimEnd() === lines[i]!.trimEnd())
        out.push({ lines: same, off: same ? Math.max(...dom.map((d, i) => Math.abs(d.w - c.measureText(lines[i]!.trimEnd()).width))) : 0, what: `${size} ${bold ? 700 : 400} ${font}: ${text}` })
        if (!same) bad.push(JSON.stringify([size, bold, dom.map(d => d.text), lines]))
        el.remove()
      }
      return { out, bad }
    })
    expect(r.out.length).toBe(120)
    expect(r.bad).toEqual([])
    // En macOS el canvas y la página reparten distinto las letras del sistema. Los cortes son los mismos y el cursor se corre menos de 3 px al final del renglón
    expect(r.out.filter(v => v.off >= (process.platform === 'darwin' ? 3 : 0.75))).toEqual([])
  })
  it('el campo invisible cae justo sobre las letras, también con zoom y giro', async () => {
    await open()
    for (const [turns, zoom] of [[0, 1], [0, 1.7], [1, 1.3]] as const) {
      await b.page.evaluate(async ([turns, zoom]) => {
        const o = h.text.fitText({ id: 'x', t: 'text', color: '#ff00ff', width: 1, x: 400, y: 300, w: turns ? 60 : 220, h: turns ? 220 : 60, text: 'Hxg largo\nsegundo', size: 30, font: h.text.defaultFont, bold: true, background: '#ffffff' }, turns)
        await h.open(h.synthetic(1000, 700), { doc: { ...h.newDoc(1000, 700), turns, objs: [o] } })
        h.stage.zoomTo(zoom)
        const c = h.at(o.x + o.w / 2, o.y + o.h / 2)
        h.stage.zoomTo(zoom)
        void c
      }, [turns, zoom] as const)
      const o = await last()
      if (o.t !== 'text') throw new Error('falta el texto')
      await click(o.x + o.w / 2, o.y + o.h / 2, { clickCount: 2 })
      await key('Home')
      await settle()
      // Mismo texto pintado por el navegador en verde encima del canvas magenta: si coinciden, casi no queda magenta.
      const area = await b.page.evaluate(() => { const r = document.querySelector('textarea')!.getBoundingClientRect(); return { x: Math.floor(r.x), y: Math.floor(r.y), width: Math.ceil(r.width), height: Math.ceil(r.height) } })
      const count = async (color: string): Promise<number> => {
        await b.page.evaluate(c => { const t = document.querySelector('textarea')!; t.style.color = c; t.style.caretColor = 'transparent'; t.setSelectionRange(0, 0) }, color)
        await settle()
        if (shots) await b.page.screenshot({ clip: area, path: `${shots}/campo-${turns}-${zoom}-${color.length}.png` })
        const png = (await b.page.screenshot({ clip: area })).toString('base64')
        return b.page.evaluate(async s => {
          const i = await createImageBitmap(await (await fetch(`data:image/png;base64,${s}`)).blob()), x = new OffscreenCanvas(i.width, i.height).getContext('2d')!
          x.drawImage(i, 0, 0)
          const { data } = x.getImageData(0, 0, i.width, i.height)
          let n = 0
          for (let k = 0; k < data.length; k += 4) if (data[k]! > 200 && data[k + 1]! < 60 && data[k + 2]! > 200) n++
          return n
        }, png)
      }
      const before = await count('transparent'), after = await count('rgb(0, 160, 0)')
      expect(before).toBeGreaterThan(500)
      expect(after / before).toBeLessThan(0.03)
      await key('Escape')
    }
  })
})

describe('recorte, giro y vista', () => {
  it('recorta con los controles, cancela y confirma', async () => {
    await open()
    await tool('crop')
    await drag(0, 0, 200, 100)
    await drag(600, 700, 600, 500)
    await shot('recorte')
    expect(await b.page.evaluate(() => h.log.filter(l => l[0] === 'crop').at(-1)![1])).toEqual({ x: 200, y: 100, w: 800, h: 400 })
    await key('Escape')
    expect((await doc()).crop).toEqual({ x: 0, y: 0, w: 1000, h: 700 })
    await tool('crop')
    await drag(1000, 700, 700, 500)
    await key('Shift+ArrowRight')
    await key('Enter')
    expect((await doc()).crop).toEqual({ x: 10, y: 0, w: 700, h: 500 })
    expect(await b.page.evaluate(() => { const r = h.stage.result(); return [h.stage.tool, r.flat!.width, r.flat!.height] })).toEqual(['select', 700, 500])
    await key('Control+z')
    expect((await doc()).crop).toEqual({ x: 0, y: 0, w: 1000, h: 700 })
  })
  it('gira, dibuja sobre lo girado y exporta', async () => {
    await open()
    await b.page.evaluate(() => h.stage.rotate(1))
    await tool('redact')
    await drag(300, 200, 420, 300)
    expect(await last()).toMatchObject({ x: 300, y: 200, w: 120, h: 100 })
    const p = await b.page.evaluate(() => { const f = h.stage.result().flat!; const g = (x: number, y: number) => f.data[(y * f.width + x) * 4]; return [f.width, f.height, g(700 - 250, 360), h.stage.doc.turns] })
    expect(p).toEqual([700, 1000, 27, 1])
    await tool('text')
    await click(600, 500)
    await b.page.keyboard.type('Derecho')
    await key('Escape')
    const o = await last()
    expect(o.t === 'text' && o.h > o.w * 2).toBe(true)
    await shot('girado-texto')
  })
  it('rueda con Ctrl, desplazamiento con barra espaciadora y botón del medio, y ajustar', async () => {
    await open(2400, 1600)
    const z = (): Promise<number> => b.page.evaluate(() => h.stage.zoom)
    const fit = await z()
    const p = await at(1200, 800)
    await b.page.mouse.move(p.x, p.y)
    await b.page.keyboard.down('Control')
    await b.page.mouse.wheel(0, -100)
    await b.page.keyboard.up('Control')
    expect(await z()).toBeGreaterThan(fit * 1.1)
    const q = await at(1200, 800)
    expect(Math.abs(q.x - p.x) + Math.abs(q.y - p.y)).toBeLessThan(3)
    await b.page.mouse.click(p.x, p.y)
    await b.page.keyboard.down('Space')
    await b.page.mouse.down()
    await b.page.mouse.move(p.x + 80, p.y + 30, { steps: 3 })
    await b.page.mouse.up()
    await b.page.keyboard.up('Space')
    const s = await at(1200, 800)
    expect(Math.abs(s.x - q.x - 80)).toBeLessThan(1.5)
    await b.page.mouse.down({ button: 'middle' })
    await b.page.mouse.move(p.x, p.y, { steps: 3 })
    await b.page.mouse.up({ button: 'middle' })
    expect(Math.abs((await at(1200, 800)).x - q.x)).toBeLessThan(1.5)
    await key('Control+1')
    expect(await z()).toBe(1)
    await key('Control+0')
    expect(await z()).toBe(fit)
    expect((await doc()).objs).toHaveLength(0)
  })
})

describe('táctil', () => {
  it('pellizcar acerca la vista y no deja nada dibujado', async () => {
    await open()
    await tool('pen')
    const cdp = await b.page.context().newCDPSession(b.page), z = await b.page.evaluate(() => h.stage.zoom)
    const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: { x: number; y: number; id: number }[]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
    await send('touchStart', [{ x: 600, y: 400, id: 1 }])
    await send('touchMove', [{ x: 598, y: 400, id: 1 }])
    await send('touchStart', [{ x: 598, y: 400, id: 1 }, { x: 700, y: 400, id: 2 }])
    for (let i = 1; i <= 5; i++) await send('touchMove', [{ x: 598 - i * 10, y: 400, id: 1 }, { x: 700 + i * 10, y: 400, id: 2 }])
    await send('touchEnd', [])
    await settle()
    const after = await b.page.evaluate(() => [h.stage.zoom, h.stage.doc.objs.length] as const)
    expect(after[0] / z).toBeGreaterThan(1.7)
    expect(after[0] / z).toBeLessThan(2.2)
    expect(after[1]).toBe(0)
  })
})

describe('estilo', () => {
  it('cambia la selección en un solo paso y recuerda el color del resaltador aparte', async () => {
    await open()
    await tool('rect')
    await drag(650, 420, 750, 470)
    await b.page.evaluate(() => { for (let w = 5; w <= 12; w++) h.stage.setStyle({ width: w }) })
    expect(await last()).toMatchObject({ width: 12 })
    await key('Control+z')
    expect(await last()).toMatchObject({ width: 4 })
    await tool('highlight')
    await b.page.evaluate(() => h.stage.setStyle({ color: '#00ff88' }))
    expect(await b.page.evaluate(() => { const a = h.stage.style.color; h.stage.setTool('arrow'); return [a, h.stage.style.color, h.log.filter(l => l[0] === 'defaults').at(-1)![1]] }))
      .toEqual(['#00ff88', '#e81123', { color: '#e81123', highlight: '#00ff88', redactColor: '#1b1b1b', width: 12, fontSize: 20, redact: 'solid' }])
  })
})

describe('estilo de lo que se dibuja después', () => {
  it('no cambia por elegir un objeto con otro estilo', async () => {
    await open()
    await tool('rect')
    await b.page.evaluate(() => h.stage.setStyle({ color: '#0078d4' }))
    await drag(650, 420, 750, 470)
    await tool('arrow')
    await b.page.evaluate(() => { h.stage.setStyle({ color: '#e81123' }) })
    await tool('select')
    await click(650, 445)
    expect(await b.page.evaluate(() => [h.stage.style.color, h.stage.drawStyle.color])).toEqual(['#0078d4', '#e81123'])
  })
  it('el mismo grosor sobre varios no deja un paso de deshacer vacío', async () => {
    await open()
    await tool('rect')
    await drag(650, 420, 750, 470)
    await b.page.evaluate(() => { const s = h.stage; s.setStyle({ width: s.style.width, color: s.style.color }) })
    await key('Control+z')
    expect((await doc()).objs).toHaveLength(0)
  })
  it('elegir el color que ya tiene un texto o un globo no agrega un paso ni borra lo que se podía rehacer', async () => {
    await open()
    await tool('text')
    await click(420, 520)
    await b.page.keyboard.type('Hola')
    await key('Escape')
    await tool('callout')
    await drag(700, 600, 820, 520)
    await b.page.keyboard.type('Mirá')
    await key('Control+Enter')
    await key('Control+a')
    const r = await b.page.evaluate(() => {
      const s = h.stage, [t, c] = s.doc.objs as [Obj, Obj], out: unknown[] = []
      s.setStyle({ color: '#0078d4' }); s.undo()
      const before = JSON.stringify(s.doc)
      s.setStyle({ color: t.color, background: false })
      out.push(t.color === c.color, JSON.stringify(s.doc) === before, s.canRedo)
      // Lo que sí cambia, cambia: el fondo de un texto
      s.setStyle({ background: true })
      out.push('background' in s.doc.objs[0]!, s.canRedo)
      return out
    })
    expect(r).toEqual([true, true, true, true, false])
  })
})

describe('ciclo de vida', () => {
  it('el componente de Svelte carga, avisa y se limpia', async () => {
    const r = await b.page.evaluate(async () => {
      h.close()
      h.px = h.synthetic(600, 400)
      const got: string[] = []
      const off = await new Promise<() => void>(ok => {
        const un = h.mount({ label: 'Mi captura', initialTool: 'rect', onready: (s: { setTool(t: string): void; tool: string }) => { got.push(s.tool); s.setTool('pen'); ok(un) }, ontool: (t: string) => got.push(t), onerror: (m: string) => got.push(m) })
      })
      const label = document.querySelector('canvas')!.getAttribute('aria-label')!
      off()
      await new Promise(r => setTimeout(r, 50))
      return [...got, label, String(document.querySelectorAll('canvas').length)]
    })
    expect(r).toEqual(['rect', 'pen', 'Mi captura', '0'])
  })
  it('destroy saca todo y deja de escuchar', async () => {
    await open()
    const r = await b.page.evaluate(() => {
      const s = h.stage, n = h.log.length
      s.destroy()
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', bubbles: true }))
      return [document.querySelectorAll('canvas, textarea').length, h.log.length - n, s.tool]
    })
    expect(r).toEqual([0, 0, 'select'])
  })
  it('al cerrarse con un texto a medias no avisa a quien ya siguió con otra imagen', async () => {
    await open()
    await tool('text')
    await click(100, 600)
    await b.page.keyboard.type('a medias')
    expect(await b.page.evaluate(() => { const s = h.stage, n = h.log.length; s.destroy(); return h.log.length - n })).toBe(0)
  })
  it('sin errores en la consola', () => { expect(b.errors).toEqual([]) })
})

describe('rendimiento', () => {
  it('4K con 50 objetos dentro de un cuadro de 60 Hz', async () => {
    const r = await b.page.evaluate(async () => {
      const w = 3840, hh = 2160, objs: Obj[] = []
      for (let i = 0; i < 50; i++) {
        const x = (i % 10) * 370 + 40, y = Math.floor(i / 10) * 410 + 40, c = { id: String(i), color: '#e81123', width: 6 }
        const all: Obj[] = [
          { ...c, t: 'rect', x, y, w: 300, h: 200 }, { ...c, t: 'arrow', a: { x, y }, b: { x: x + 280, y: y + 160 } },
          { ...c, t: 'redact', mode: 'blur', x, y, w: 320, h: 160, strength: 16 }, { ...c, t: 'redact', mode: 'pixelate', x, y, w: 320, h: 160, strength: 16 },
          h.text.fitText({ ...c, t: 'text', x, y, w: 300, h: 50, text: 'Texto de varias palabras', size: 40, font: h.text.defaultFont, bold: true }, 0),
          { ...c, t: 'highlight', width: 40, pts: [{ x, y }, { x: x + 300, y: y + 5 }] }, { ...c, t: 'step', x: x + 40, y: y + 40, r: 32 },
          { ...c, t: 'pen', pts: Array.from({ length: 200 }, (_, k) => ({ x: x + k * 1.5, y: y + 80 + Math.sin(k / 8) * 60 })) },
          { ...c, t: 'stamp', kind: 'warning', x, y, w: 120, h: 120 }, { ...c, t: 'ellipse', x, y, w: 300, h: 180 }
        ]
        objs.push(all[i % 10]!)
      }
      const d: Doc = { ...h.newDoc(w, hh), objs }
      await h.open(h.synthetic(w, hh), { doc: d }, { w, h: hh })
      h.stage.zoomTo(1)
      const s = h.stage as unknown as { draft: Doc | null; paint(): void; canvas: HTMLCanvasElement }
      const run = async (label: string, change: (i: number) => void) => {
        const js: number[] = [], gaps: number[] = []
        let prev = 0
        await new Promise<void>(done => {
          let i = 0
          const step = (t: number): void => {
            if (prev) gaps.push(t - prev)
            prev = t
            const a = performance.now()
            change(i)
            s.paint()
            js.push(performance.now() - a)
            if (++i < 120) requestAnimationFrame(step); else done()
          }
          requestAnimationFrame(step)
        })
        // Costo real con la GPU incluida: muchos cuadros seguidos y una sola lectura al final para esperarla.
        const t = performance.now(), n = 60
        for (let i = 0; i < n; i++) { change(i); s.paint() }
        s.canvas.getContext('2d')!.getImageData(0, 0, 1, 1)
        const total = (performance.now() - t) / n
        const q = (v: number[], p: number) => +v.sort((x, y) => x - y)[Math.floor(v.length * p)]!.toFixed(2)
        return { label, js50: q(js, 0.5), js95: q(js, 0.95), gap50: q(gaps, 0.5), gap95: q(gaps, 0.95), conGPU: +total.toFixed(2) }
      }
      const shift = (id: number) => (i: number) => {
        const o = objs[id]!
        const m = o.t === 'arrow' ? { ...o, b: { x: o.b.x + i, y: o.b.y } } : { ...o, x: (o as { x: number }).x + i } as Obj
        s.draft = { ...d, objs: objs.map(v => v === o ? m : v) }
      }
      const big: Obj = { id: 'g', t: 'redact', mode: 'pixelate', color: '#000000', width: 1, x: 100, y: 100, w: 1900, h: 1000, strength: 20 }
      const out = [await run('mover una flecha', shift(1)), await run('mover una zona desenfocada', shift(2))]
      out.push(await run('mover una zona de 1900 × 1000 sobre todo lo demás', i => { s.draft = { ...d, objs: [...objs, { ...big, x: 100 + i }] } }))
      const t = performance.now()
      s.draft = null
      const f = h.stage.result().flat!
      return { out, exportar: Math.round(performance.now() - t), size: [f.width, f.height], canvas: [s.canvas.width, s.canvas.height] }
    })
    if (shots) writeFileSync(`${shots}/rendimiento.json`, JSON.stringify(r, null, 1))
    expect(r.canvas).toEqual([3840, 2160])
    expect(r.out[0]!.js95).toBeLessThan(16.7)
  }, 60_000)
})
