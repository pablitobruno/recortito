const { app, BrowserWindow } = require('electron')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const [w, h] = process.argv.slice(-2).map(Number)
app.setPath('userData', join(tmpdir(), 'recortito-galeria-datos'))
// Fuera de la pantalla y sin foco: no molesta en el escritorio
app.whenReady().then(() => { const win = new BrowserWindow({ x: -4000, y: -4000, width: w, height: h, useContentSize: true, show: false, frame: false, skipTaskbar: true, webPreferences: { sandbox: true, contextIsolation: true, backgroundThrottling: false } }); win.loadURL('about:blank'); win.showInactive() })
