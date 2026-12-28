// Comprueba los controles comunes en Electron, fuera de la pantalla y sin foco:  node tests/ui/galeria/comprobar.mjs [carpeta-de-capturas]
// Teclado, foco, capas, contraste medido sobre píxeles y fuentes realmente usadas.
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { _electron } from 'playwright-core'
import { build } from 'vite'
import { medir } from './contraste.mjs'
import { outDir } from './vite.config.mjs'

const shots = process.argv[2]
await build({ configFile: join(import.meta.dirname, 'vite.config.mjs') })
const app = await _electron.launch({ executablePath: createRequire(import.meta.url)('electron'), args: [join(import.meta.dirname, 'ventana.cjs'), '1100', '800'] })
const page = await app.firstWindow()
page.setDefaultTimeout(5000)
let fails = 0
const ok = (name, cond, extra = '') => { if (!cond) fails++; console.log(cond ? 'ok   ' : 'FALLA', name, cond ? '' : extra) }
page.on('pageerror', e => ok('sin errores en la página', false, e.message))
const go = async (file, q = {}) => {
  await page.goto(`${pathToFileURL(join(outDir, file))}?${new URLSearchParams(q)}`)
  await page.waitForSelector('html[data-ready]')
  await page.waitForTimeout(300)
}
const shot = async name => { if (shots) await page.screenshot({ path: join(shots, `${name}.png`) }) }

try {
  const log = () => page.evaluate(() => window.notes), active = () => page.evaluate(() => { const a = document.activeElement; return (a.getAttribute('aria-label') ?? a.textContent).trim() })
  const K = k => page.keyboard.press(k)
  await go('index.html', { page: 'controls' })
  // Menú con teclado
  const retardo = page.locator('button[aria-haspopup=menu]')
  await retardo.focus(); await K('Enter'); await page.waitForTimeout(50)
  ok('Enter abre y enfoca la primera', (await active()).startsWith('Sin retardo'), await active())
  await K('ArrowUp'); ok('flecha arriba da la vuelta', (await active()) === 'Eliminar', await active())
  await K('i'); ok('búsqueda al escribir', (await active()) === 'Incluir puntero', await active())
  await K('ArrowDown'); ok('saltea deshabilitados', (await active()) === 'Eliminar', await active())
  await K('Escape'); await page.waitForTimeout(50)
  ok('Escape cierra', await page.locator('[role=menu]').count() === 0); ok('vuelve el foco', (await active()) === 'Retardo', await active())
  ok('nada llega a window', !(await log()).some(l => l.startsWith('win:Esc') || l === 'win:i'), JSON.stringify(await log()))
  await K('ArrowDown'); await K('ArrowDown'); await K('Enter'); await page.waitForTimeout(50)
  ok('elige con Enter', (await log()).includes('menu:3') && await page.locator('[role=menu]').count() === 0, JSON.stringify(await log()))
  await retardo.click(); await page.waitForTimeout(50); ok('con el mouse no marca opción', (await page.evaluate(() => document.activeElement.role)) === 'menu')
  await retardo.click(); await page.waitForTimeout(50); ok('segundo clic cierra', await page.locator('[role=menu]').count() === 0)
  await retardo.click(); await page.locator('[role=menuitemcheckbox]').click(); ok('keepOpen no cierra', await page.locator('[role=menu]').count() === 1 && await page.locator('[role=menuitemcheckbox]').getAttribute('aria-checked') === 'false')
  await page.locator('h1').click(); ok('clic afuera cierra', await page.locator('[role=menu]').count() === 0)
  await retardo.click(); const chk = page.getByLabel('Mostrar la lupa'); await chk.click({ force: true }); ok('el clic que cierra no hace otra cosa', await chk.isChecked()); await chk.click(); ok('el siguiente sí', !(await chk.isChecked()))
  // Menú que abre un diálogo: el foco vuelve al botón
  await retardo.click(); await page.getByRole('menuitem', { name: 'Eliminar' }).click(); await page.waitForTimeout(300)
  ok('peligro: foco en Cancelar', (await active()) === 'Cancelar', await active())
  await K('Tab'); ok('Tab queda en el diálogo', (await active()) === 'Eliminar', await active()); await K('Shift+Tab'); ok('Mayús+Tab también', (await active()) === 'Cancelar', await active())
  await page.locator('dialog [data-act=primary]').click(); await page.waitForTimeout(100); ok('error de la acción visible y sigue abierto', (await page.locator('dialog [role=alert]').textContent()).includes('otro programa'))
  await K('Escape'); await page.waitForTimeout(50); ok('Escape cierra el diálogo', await page.locator('dialog').count() === 0); ok('foco al botón del menú', (await active()) === 'Retardo', await active()); ok('Escape no se filtra', !(await log()).includes('win:Escape'))
  // Barra de herramientas
  const bar = page.locator('[role=toolbar]'); ok('una sola parada', await bar.locator('button:not([tabindex="-1"]):not(:disabled)').count() === 1); ok('arranca en la elegida', await bar.locator('button:not([tabindex="-1"]):not(:disabled)').getAttribute('aria-label') === 'rect')
  await bar.locator('button:not([tabindex="-1"]):not(:disabled)').focus(); await K('ArrowRight'); ok('flecha derecha', (await active()) === 'ellipse'); await K('End'); ok('Fin saltea deshabilitado', (await active()) === 'Deshacer', await active()); await K('ArrowRight'); ok('da la vuelta', (await active()) === 'select')
  await page.waitForTimeout(600); ok('globo con teclado', await page.locator('.ui-tooltip:popover-open').count() === 1 && (await page.locator('.ui-tooltip').textContent()) === 'selectS', await page.locator('.ui-tooltip').textContent().catch(() => ''))
  await page.locator('[aria-label=Deshacer]').hover(); await page.waitForTimeout(700); ok('globo con mouse', (await page.locator('.ui-tooltip').textContent()) === 'DeshacerCtrl + Z', await page.locator('.ui-tooltip').textContent())
  // Número
  const num = page.getByRole('spinbutton', { name: 'Grosor' }); await num.fill('99'); await K('Enter'); ok('recorta al máximo', await num.inputValue() === '40', await num.inputValue()); await K('ArrowDown'); ok('flecha', await num.inputValue() === '39'); await num.fill('abc'); await K('Tab'); ok('texto inválido vuelve', await num.inputValue() === '39'); 
  // Segmentos
  await page.getByRole('radio', { name: 'PNG' }).focus(); await K('ArrowRight'); ok('segmento', (await active()) === 'JPG' && await page.getByRole('radio', { name: 'JPG' }).getAttribute('aria-checked') === 'true')
  // Colores
  await page.getByRole('radio', { name: 'Rojo' }).focus(); await K('ArrowRight'); ok('color con flecha', (await log()).includes('col:#ff8c00')); await page.locator('[aria-label="Otro color"]').click(); await page.waitForTimeout(250)
  const f = page.getByLabel('Saturación y brillo'), b = await f.boundingBox(); await page.mouse.move(b.x + 5, b.y + 5); await page.mouse.down(); await page.mouse.move(b.x + b.width + 50, b.y + b.height / 2, { steps: 4 }); await page.mouse.up(); ok('arrastre en el campo', /col:#8[0-3]4[0-9]00/.test((await log()).at(-1)), JSON.stringify((await log()).slice(-2)))
  const hex = page.getByLabel('Color en hexadecimal'); await hex.fill('#12zz'); await K('Enter'); ok('hex inválido avisa', await page.getByText('Escribí un color como').count() === 1); await hex.fill('1a73e8'); await K('Enter'); ok('hex válido', (await log()).at(-1) === 'col:#1a73e8' && await hex.inputValue() === '#1a73e8', await hex.inputValue()); await K('Escape'); await page.waitForTimeout(50); ok('cierra editor', await page.getByLabel('Color en hexadecimal').count() === 0 && (await active()).startsWith('Otro color'), await active())
  // Lista desplegable y grabador
  await go('index.html', { page: 'settings' }); const sel = page.locator('select'); ok('nombre desde la tarjeta', await page.getByRole('combobox', { name: 'Tema de la aplicación' }).count() === 1)
  await sel.focus(); await K('Space'); await page.waitForTimeout(80); ok('abre', await sel.evaluate(e => e.matches(':open'))); await K('Escape'); await page.waitForTimeout(80); ok('Escape cierra la lista sin filtrarse', !(await sel.evaluate(e => e.matches(':open'))) && !(await log()).includes('win:Escape'), JSON.stringify(await log()))
  await K('Space'); await K('o'); await K('Enter'); await page.waitForTimeout(80); ok('elige escribiendo', (await log()).includes('sel:dark'), JSON.stringify(await log())); ok('texto actualizado', (await sel.locator('.value').textContent()) === 'Oscuro')
  ok('interruptor con nombre', await page.getByRole('switch', { name: 'Guardar capturas automáticamente' }).getAttribute('aria-checked') === 'true')
  const rec = page.locator('.rec .btn'), txt = () => rec.innerText(); const count = async s => (await log()).filter(l => l === s).length
  await rec.click(); ok('grabando', (await txt()) === 'Presioná el atajo…', await txt()); await page.keyboard.down('Control'); ok('muestra modificadores', (await txt()) === 'Ctrl + …', await txt()); await page.keyboard.up('Control')
  await K('k'); ok('letra sola se rechaza', (await page.locator('.rec [role=alert]').textContent()).startsWith('Sumá Ctrl')); await K('Control+c'); ok('Ctrl+C se rechaza', (await page.locator('.rec [role=alert]').textContent()).startsWith('Esa combinación'))
  await K('Control+Shift+k'); ok('graba', (await log()).includes('hk:Control+Shift+K') && (await txt()) === 'Ctrl + Mayús + K', await txt() + JSON.stringify(await log())); ok('avisa inicio y fin', await count('rec:true') === 1 && await count('rec:false') === 1)
  await rec.click(); await K('Escape'); await page.waitForTimeout(50); ok('Escape cancela sin filtrarse', (await txt()) === 'Ctrl + Mayús + K' && !(await log()).includes('win:Escape'), JSON.stringify(await log()))
  const ev = (type, code, key, mods = {}) => page.evaluate(a => document.activeElement.dispatchEvent(new KeyboardEvent(a[0], { code: a[1], key: a[2], bubbles: true, cancelable: true, ...a[3] })), [type, code, key, mods])
  await rec.click(); await ev('keyup', 'PrintScreen', 'PrintScreen'); ok('Impr Pant solo con keyup', (await txt()) === 'Impr Pant', await txt())
  await rec.click(); await ev('keydown', 'ControlLeft', 'Control', { ctrlKey: true }); await ev('keydown', 'ShiftLeft', 'Shift', { ctrlKey: true, shiftKey: true }); await ev('keyup', 'ShiftLeft', 'Shift', { ctrlKey: true }); await ev('keyup', 'ControlLeft', 'Control'); await ev('keyup', 'PrintScreen', 'PrintScreen'); ok('recuerda modificadores ya soltados', (await txt()) === 'Ctrl + Mayús + Impr Pant', await txt())
  await rec.click(); await K('Backspace'); ok('Retroceso quita', (await txt()) === 'Sin atajo' && (await log()).at(-2) === 'hk:null' || (await log()).includes('hk:null'))
  // Capa
  await go('capa.html', { material: 'system' }); await page.click('text=Rectángulo'); await page.waitForTimeout(60); await page.mouse.click(500, 600); const at = a => page.locator('.bg').getAttribute(a)
  ok('cerrar un menú no empieza una selección', await at('data-hits') === '0' && await page.locator('[role=menu]').count() === 0); await page.mouse.click(500, 600); ok('el siguiente sí', await at('data-hits') === '1')
  await page.click('text=Rectángulo'); await page.click('[aria-label="Color y grosor"]'); await page.waitForTimeout(60); ok('pasa de un menú a otro en un clic', await page.locator('[role=dialog]').count() === 1 && await page.locator('[role=menu]').count() === 0)
  await K('Escape'); ok('Escape solo cierra', await at('data-esc') === '0'); await K('Escape'); ok('el segundo llega a la capa', await at('data-esc') === '1')
  // Aspecto en vivo y sin main
  await page.evaluate(() => window.pushLook({ theme: 'dark', material: 'solid', accent: { fill: '#ff0000', text: '#ff8888', on: '#ffffff' } })); const ds = () => page.evaluate(() => ({ ...document.documentElement.dataset, bg: getComputedStyle(document.body).backgroundColor, a: getComputedStyle(document.documentElement).getPropertyValue('--accent-fill') }))
  let d = await ds(); ok('cambio en vivo', d.theme === 'dark' && d.material === 'solid' && d.bg === 'rgb(32, 32, 32)' && d.a === '#ff0000', JSON.stringify(d))
  await go('index.html', { material: 'system' }); d = await ds(); ok('con material el fondo es transparente', d.bg === 'rgba(0, 0, 0, 0)', d.bg)
  await go('index.html', { fail: 1 }); d = await ds(); ok('sin main usa el básico', d.material === 'solid' && d.bg !== 'rgba(0, 0, 0, 0)', JSON.stringify(d))
  // Angosta y compacta, y texto largo
  await page.setViewportSize({ width: 620, height: 700 }); await go('index.html', { compact: 1 }); ok('sin desborde horizontal', await page.evaluate(() => { const m = document.querySelector('main'); return m.scrollWidth <= m.clientWidth }))
  await page.emulateMedia({ reducedMotion: 'reduce' }); ok('movimiento reducido', await page.evaluate(() => getComputedStyle(document.querySelector('.btn')).transitionDuration.includes('1e-05')))

  // Contraste: 4,5 para texto y 3 para íconos, también sobre las capturas menos favorables
  await page.emulateMedia({ reducedMotion: null }); await page.setViewportSize({ width: 1100, height: 800 })
  const check = async name => {
    const bad = (await medir(page)).filter(r => !r.off && r.ratio < (r.text.startsWith('icono:') ? 3 : 4.5))
    ok(`contraste ${name}`, !bad.length, JSON.stringify(bad)); await shot(name)
  }
  for (const platform of ['win32', 'darwin']) for (const theme of ['light', 'dark']) {
    for (const p of ['settings', 'controls', 'history', 'icons']) { await go('index.html', { page: p, platform, theme }); await check(`${platform}-${theme}-${p}`) }
    for (const bg of ['white', 'black', 'stripes', 'checker']) {
      await go('capa.html', { bg, platform, theme, material: platform === 'darwin' ? 'vibrancy' : 'system' })
      await page.click('text=Rectángulo'); await page.keyboard.press('ArrowDown'); await page.waitForTimeout(300); await check(`${platform}-${theme}-capa-${bg}-menu`)
      await page.keyboard.press('Escape'); await page.click('[aria-label="Color y grosor"]'); await page.waitForTimeout(300); await check(`${platform}-${theme}-capa-${bg}-panel`)
    }
  }
  for (const theme of ['light', 'dark']) {
    await page.emulateMedia({ forcedColors: 'active', colorScheme: theme })
    await go('index.html', { page: 'settings', theme }); await page.click('select'); await page.keyboard.press('ArrowDown'); await page.waitForTimeout(250); await check(`alto-contraste-${theme}`)
  }
  await page.emulateMedia({ forcedColors: 'none', colorScheme: 'light' })

  if (process.platform === 'win32') {
    // document.fonts.check() miente con «Segoe UI Variable»: se pregunta qué fuente se usó de verdad
    await go('index.html', { page: 'settings' })
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('DOM.enable'); await cdp.send('CSS.enable')
    const { root } = await cdp.send('DOM.getDocument')
    for (const [selector, expected] of [['h1', 'Display'], ['.setting [id$="-t"]', 'Text'], ['.setting .t-caption', 'Small'], ['.btn .text', 'Text']]) {
      const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector })
      const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId })
      ok(`fuente de ${selector}`, fonts[0]?.postScriptName.startsWith(`Segoe-UI-Variable-${expected}`), JSON.stringify(fonts))
    }
  }
} catch (e) {
  ok('la comprobación llegó al final', false, e.message)
} finally {
  await app.close()
}
console.log(fails ? `${fails} fallas` : 'Todo bien')
process.exitCode = fails ? 1 : 0
