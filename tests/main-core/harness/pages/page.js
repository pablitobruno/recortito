// Página mínima para probar el proceso principal: guarda lo que llega y dibuja lo justo
const { call, on } = window.bridge
window.seen = {}
for (const name of ['look', 'settings', 'overlay:end', 'full:go', 'full:active', 'history:changed', 'updates:state', 'hotkeys:status', 'toast:data']) {
  window.seen[name] = []
  on(name, d => window.seen[name].push(d))
}
const c = document.querySelector('canvas'), x = c?.getContext('2d')
const paint = px => { c.width = px.width; c.height = px.height; x.putImageData(new ImageData(new Uint8ClampedArray(px.data), px.width, px.height), 0, 0) }
window.begins = 0
on('overlay:begin', d => {
  window.begins++
  window.last = d
  if (window.deaf) return
  paint(d.frame)
  c.style.width = `${d.frame.width / devicePixelRatio}px`
  call('overlay:painted', d.session)
})
// main no muestra el aviso hasta saber cuánto ocupa
on('toast:data', () => call('toast:fit', 112))
on('overlay:end', () => { c.width = 1; c.height = 1 })
// Se prueba desde la página porque Playwright evalúa por fuera de la política de contenido
try { new Function('return 1')() } catch { window.evalBlocked = true }
const inline = document.createElement('script')
inline.textContent = 'window.inlineRan = true'
document.head.append(inline)
window.inlineBlocked = !window.inlineRan
window.look = await call('app:look')
if (location.pathname.startsWith('/pin')) { window.pin = await call('pin:get'); paint(window.pin.pixels); c.style.width = '100vw' }
