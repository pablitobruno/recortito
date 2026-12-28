// Mide contraste real: texto resuelto por el navegador contra los píxeles pintados detrás.
export async function medir(page) {
  const items = await page.evaluate(() => {
    const cv = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })
    const rgba = c => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255] }
    const out = []
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    const push = (el, r, text) => { if (r.width < 2 || r.height < 2 || r.top < 0 || r.left < 0 || r.bottom > innerHeight || r.right > innerWidth) return
      const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); if (!top || !(el.contains(top) || top.contains(el))) return
      const s = getComputedStyle(el); let o = 1; for (let e = el; e; e = e.parentElement) o *= +getComputedStyle(e).opacity
      const c = rgba(s.color); out.push({ text, x: r.x, y: r.y, w: r.width, h: r.height, c: [c[0], c[1], c[2], c[3] * o], off: !!el.closest(':disabled, .off, .disabled') }) }
    while (w.nextNode()) { const t = w.currentNode; if (!t.textContent.trim() || t.parentElement.closest('.sr-only, script, .bg')) continue; const g = document.createRange(); g.selectNodeContents(t); push(t.parentElement, g.getBoundingClientRect(), t.textContent.trim().slice(0, 40)) }
    for (const i of document.querySelectorAll('input:not([type=range],[type=checkbox])')) push(i, (b => new DOMRect(b.x + 4, b.y + 4, b.width - 8, b.height - 8))(i.getBoundingClientRect()), 'campo:' + (i.value || i.placeholder))
    for (const i of document.querySelectorAll('.icon')) if (i.checkVisibility({ opacityProperty: true })) push(i, i.getBoundingClientRect(), 'icono:' + (i.closest('[aria-label]')?.ariaLabel ?? i.parentElement.textContent.trim()).slice(0, 30))
    return out
  })
  await page.evaluate(() => { const s = new CSSStyleSheet(); s.replaceSync('*{forced-color-adjust:none!important;color:transparent!important;caret-color:transparent!important;transition:none!important}::placeholder{color:transparent!important}.icon svg{visibility:hidden}*{-webkit-text-security:none}'); document.adoptedStyleSheets = [s] })
  await page.waitForTimeout(120)
  const png = (await page.screenshot()).toString('base64')
  await page.evaluate(() => { document.adoptedStyleSheets = [] })
  return page.evaluate(async ({ png, items }) => {
    const bytes = Uint8Array.from(atob(png), c => c.charCodeAt(0)); const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    const cv = new OffscreenCanvas(bmp.width, bmp.height).getContext('2d', { willReadFrequently: true }); cv.drawImage(bmp, 0, 0); const k = bmp.width / innerWidth
    const L = c => { const f = v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4 }; return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]) }
    return items.map(i => { const d = cv.getImageData(Math.floor(i.x * k), Math.floor(i.y * k), Math.max(1, Math.floor(i.w * k)), Math.max(1, Math.floor(i.h * k))).data
      const rs = []; for (let p = 0; p < d.length; p += 4 * 7) { const b = [d[p], d[p + 1], d[p + 2]], f = b.map((v, j) => i.c[j] * i.c[3] + v * (1 - i.c[3])); const x = L(b), y = L(f); rs.push((Math.max(x, y) + .05) / (Math.min(x, y) + .05)) }
      rs.sort((a, b) => a - b); return { text: i.text, off: i.off, ratio: +rs[Math.floor(rs.length * .02)].toFixed(2) } })
  }, { png, items })
}
