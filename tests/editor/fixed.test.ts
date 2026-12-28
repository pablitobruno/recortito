import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Doc, Obj } from '../../src/shared/doc'
import { launch, type Bench } from './launch'

// Modo de Lite, en un monitor al 150 %: la posición de cada píxel tiene que coincidir con la pantalla congelada.
const shots = process.env.SHOTS
const region = { x: 150, y: 90, w: 600, h: 420 }
let b: Bench
const open = (extra: object = {}): Promise<void> => b.page.evaluate(async ([r, extra]) => {
  const px = h.synthetic(1500, 1000), k = devicePixelRatio
  await h.open(px, { mode: 'fixed', scaleFactor: k, doc: { ...h.newDoc(1500, 1000), crop: r }, ...extra }, { x: r.x / k, y: r.y / k, w: r.w / k, h: r.h / k })
}, [region, extra] as const)
const read = async (): Promise<{ w: number; h: number }> => {
  const png = (await b.page.screenshot({ scale: 'device', ...(shots ? { path: `${shots}/fijo.png` } : {}) })).toString('base64')
  return b.page.evaluate(async s => {
    const i = await createImageBitmap(await (await fetch(`data:image/png;base64,${s}`)).blob()), x = new OffscreenCanvas(i.width, i.height).getContext('2d')!
    x.drawImage(i, 0, 0)
    Object.assign(window, { screen_: x.getImageData(0, 0, i.width, i.height) })
    return { w: i.width, h: i.height }
  }, png)
}
const mouse = async (x0: number, y0: number, x1: number, y1: number): Promise<void> => {
  const [p, q] = await b.page.evaluate(([a, c, d, e]) => [h.at(a, c), h.at(d, e)] as const, [x0, y0, x1, y1] as const)
  await b.page.mouse.move(p.x, p.y)
  await b.page.mouse.down()
  await b.page.mouse.move(q.x, q.y, { steps: 5 })
  await b.page.mouse.up()
}

beforeAll(async () => { b = await launch(1.5) }, 60_000)
afterAll(async () => { await b?.close() })

describe('modo fijo (Lite) al 150 %', () => {
  it('un píxel de imagen es un píxel de pantalla, y afuera no pinta nada', async () => {
    await open()
    await read()
    const r = await b.page.evaluate(r => {
      const s = (window as never as { screen_: ImageData }).screen_, px = h.px!
      let bad = 0, outside = 0
      for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) {
        const i = ((r.y + y) * s.width + r.x + x) * 4, j = ((r.y + y) * px.width + r.x + x) * 4
        if (s.data[i] !== px.data[j] || s.data[i + 1] !== px.data[j + 1] || s.data[i + 2] !== px.data[j + 2]) bad++
      }
      for (let x = r.x - 15; x < r.x + r.w + 15; x++) for (const y of [r.y - 1, r.y - 10, r.y + r.h, r.y + r.h + 10]) if (s.data[(y * s.width + x) * 4] !== 0x7a) outside++
      return { dpr: devicePixelRatio, bad, outside }
    }, region)
    expect(r).toEqual({ dpr: 1.5, bad: 0, outside: 0 })
  })
  it('dibuja con las coordenadas de la pantalla entera y trazos a la escala del monitor', async () => {
    await open()
    await mouse(200, 150, 400, 260)
    await b.page.keyboard.press('r')
    await mouse(450, 150, 650, 300)
    await b.page.keyboard.press('t')
    const p = await b.page.evaluate(() => h.at(220, 400))
    await b.page.mouse.click(p.x, p.y)
    await b.page.keyboard.type('Lite')
    await b.page.keyboard.press('Escape')
    const objs = await b.page.evaluate(() => h.stage.doc.objs)
    expect(objs[0]).toMatchObject({ t: 'arrow', a: { x: 200, y: 150 }, b: { x: 400, y: 260 }, width: 6 })
    expect(objs[1]).toMatchObject({ t: 'rect', x: 450, y: 150, w: 200, h: 150 })
    expect(objs[2]).toMatchObject({ t: 'text', size: 30 })
    await read()
    const [flat, trimmed] = await b.page.evaluate(async () => {
      const { doc, flat } = h.stage.result(), t = h.scene.trimToCrop(h.px!, doc), again = await h.flat(t.doc, t.base)
      return [[flat!.width, flat!.height], again.data.every((v, i) => v === flat!.data[i])]
    })
    expect(flat).toEqual([600, 420])
    // Entregar solo la región, sin el resto de la pantalla, da exactamente la misma imagen.
    expect(trimmed).toBe(true)
  })
  it('las herramientas de Completa no se activan y Escape sin nada elegido queda para la ventana', async () => {
    await open()
    for (const k of ['c', 'n', 'g']) await b.page.keyboard.press(k)
    expect(await b.page.evaluate(() => h.stage.tool)).toBe('arrow')
    await b.page.evaluate(() => { Object.assign(window, { esc: 0 }); addEventListener('keydown', e => { if (e.key === 'Escape') (window as never as { esc: number }).esc++ }) })
    await mouse(200, 150, 400, 260)
    await b.page.keyboard.press('Escape')
    expect(await b.page.evaluate(() => (window as never as { esc: number }).esc)).toBe(0)
    await b.page.keyboard.press('Escape')
    expect(await b.page.evaluate(() => (window as never as { esc: number }).esc)).toBe(1)
  })
  it('cambiar la región conserva lo dibujado, también al deshacer', async () => {
    await open()
    await mouse(200, 150, 400, 260)
    const r = await b.page.evaluate(() => {
      const next = { x: 180, y: 120, w: 300, h: 200 }
      h.stage.setRegion(next)
      const steps = h.stage.canUndo
      h.stage.undo()
      const crop = h.stage.doc.crop
      h.stage.redo()
      const f = h.stage.result().flat!
      return { steps, crop, n: h.stage.doc.objs.length, size: [f.width, f.height], canvas: h.stage.canvas.width }
    })
    expect(r).toEqual({ steps: true, crop: { x: 180, y: 120, w: 300, h: 200 }, n: 1, size: [300, 200], canvas: 300 + 42 })
  })
  it('forma libre: lo transparente sigue transparente y ocultar no lo deja asomar', async () => {
    const r = await b.page.evaluate(async () => {
      const px = h.noise(80, 80)
      for (let y = 0; y < 80; y++) for (let x = 0; x < 40; x++) px.data[(y * 80 + x) * 4 + 3] = 0
      const o: Obj = { id: 'r', t: 'redact', mode: 'pixelate', color: '#000000', width: 1, strength: 10, x: 20, y: 20, w: 40, h: 40 }
      const f = await h.flat({ ...h.newDoc(80, 80), objs: [o] } as Doc, px), a = (x: number, y: number) => f.data[(y * 80 + x) * 4 + 3]
      return [a(5, 5), a(70, 5), a(25, 25), a(55, 25)]
    })
    expect(r).toEqual([0, 255, 0, 255])
  })
  it('una captura altísima se abre, se recorre y se exporta', async () => {
    const r = await b.page.evaluate(async () => {
      await h.open(h.noise(1000, 20_000), {}, { w: 800, h: 560 })
      const fit = h.stage.zoom
      h.stage.zoomTo(1)
      h.stage.nudge({ x: 0, y: 1 }, 1, false)
      const f = h.scene.toPixels(h.stage.flatten())
      return [fit > 0.03, f.height, f.data.every((v, i) => v === h.px!.data[i])]
    })
    expect(r).toEqual([true, 20_000, true])
  })
  it('sin errores en la consola', () => { expect(b.errors).toEqual([]) })
})
