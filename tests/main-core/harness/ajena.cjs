// Ventana de otro programa para tests/main-core/win32.test.ts: blanca con una franja roja abajo, lejos de cualquier monitor.
const { BrowserWindow, app } = require('electron')
app.setPath('userData', process.argv[2])
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion')
app.whenReady().then(async () => {
  const w = new BrowserWindow({ x: -20000, y: -20000, width: 300, height: 200, title: 'prueba', frame: false, thickFrame: false, roundedCorners: false, show: false, skipTaskbar: true, focusable: false })
  await w.loadURL('data:text/html,<title>prueba</title><body style="margin:0;height:100vh;background:linear-gradient(white 90%25,red 90%25)">')
  w.showInactive()
  await new Promise(r => setTimeout(r, 400))
  process.stdout.write(`<${w.getNativeWindowHandle().readBigUInt64LE()}>`)
})
