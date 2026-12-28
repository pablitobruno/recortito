// Lite en muchas combinaciones de resolución y escala, con pantallas inventadas: lo copiado es exacto y ninguna barra se sale.
// Uso: node tests/e2e/pantallas.e2e.mjs <carpeta out> <carpeta temporal> [filtro]
import { join } from 'node:path'
import { launch, sleep, until } from './apoyo/lite.mjs'

const [, , out, tmp, only = ''] = process.argv
const sizes = [
  [1366, 768, 1, 'notebook chica'], [1280, 800, 1.25, 'tablet'], [1920, 1080, 1.5, 'notebook al 150 %'], [1920, 1080, 1.75, 'poco lugar'],
  [2560, 1440, 1, 'monitor grande'], [2736, 1824, 2, 'proporción 3:2'], [3440, 1440, 1.1, 'ultraancha'], [3840, 2160, 1.5, '4K'], [3840, 2160, 2.25, '4K con escala grande'], [1080, 1920, 1, 'vertical'], [1200, 1920, 1.5, 'vertical angosta']
].filter(s => s.join(' ').includes(only))
let failed = 0

async function one([w, h, k, name]) {
  const lines = [`\n— ${name}: ${w}x${h} al ${Math.round(k * 100)} %`]
  const ok = (what, cond, extra) => { if (!cond) failed++; lines.push(`${cond ? 'ok   ' : 'FALLA'} ${what}${extra === undefined || cond ? '' : `  ${JSON.stringify(extra)}`}`) }
  const a = await launch(out, join(tmp, `${w}-${h}-${k}`), { screen: `${w}x${h}@${k}`, scale: k })
  try {
    const p = await a.page('overlay'), css = v => (v + .5) / k
    ok('usa esa escala', Math.abs(await p.evaluate(() => devicePixelRatio) - k) < .001)
    const inside = n => p.getByRole('toolbar', { name: n }).evaluate((e, v) => { const b = e.getBoundingClientRect(); return { ok: b.left >= 0 && b.top >= 0 && b.right <= v[0] + .5 && b.bottom <= v[1] + .5 && e.scrollWidth <= e.clientWidth + 1, b: [b.left, b.top, b.right, b.bottom].map(Math.round), v } }, [w / k, h / k])
    for (const [where, r] of [['arriba a la izquierda', { x: 0, y: 0, w: 201, h: 151 }], ['en el medio', { x: (w >> 1) - 87, y: (h >> 1) - 65, w: 175, h: 131 }], ['abajo a la derecha', { x: w - 201, y: h - 151, w: 201, h: 151 }], ['pantalla completa', { x: 0, y: 0, w, h }]]) {
      await a.main(() => { globalThis.test.image = null })
      await a.start()
      if (where === 'arriba a la izquierda') { const m = await inside('Captura'); ok('la barra de captura entra', m.ok, m) }
      await p.mouse.move(css(r.x), css(r.y)); await p.mouse.down(); await p.mouse.move(css(r.x + (r.w >> 1)), css(r.y + (r.h >> 1)), { steps: 2 }); await p.mouse.move(css(r.x + r.w - 1), css(r.y + r.h - 1), { steps: 2 }); await p.mouse.up()
      await p.getByRole('button', { name: 'Copiar', exact: true }).waitFor({ timeout: 6000 })
      const m = await inside('Edición rápida'); ok(`${where}: la barra de edición entra`, m.ok, m)
      await p.keyboard.press('Control+c')
      await until(() => a.main(() => Boolean(globalThis.test.image)))
      const bad = await a.main(async (_, r) => {
        const { platform } = globalThis.__app, px = await platform.grabDisplay(platform.displays()[0]), g = globalThis.test.image
        if (!g || g.width !== r.w || g.height !== r.h) return { got: g && [g.width, g.height], r }
        let bad = 0
        for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) { const i = (y * r.w + x) * 4, j = ((r.y + y) * px.width + r.x + x) * 4; if (g.data[i] !== px.data[j] || g.data[i + 1] !== px.data[j + 1] || g.data[i + 2] !== px.data[j + 2]) bad++ }
        return bad
      }, r)
      ok(`${where}: lo copiado es exacto`, bad === 0, bad)
      await until(async () => !(await a.active())); await sleep(120)
    }
    ok('sin errores', a.errors.length === 0, a.errors)
  } catch (e) { ok(name, false, e.message.slice(0, 500)) }
  await a.app.close()
  console.log(lines.join('\n'))
}
// De a tres: más juntas competirían por la placa de video
const queue = [...sizes]
await Promise.all([0, 1, 2].map(async () => { for (let s; (s = queue.shift());) await one(s) }))
console.log(failed ? `\n${failed} fallas` : '\ntodo bien')
process.exit(failed ? 1 : 0)
