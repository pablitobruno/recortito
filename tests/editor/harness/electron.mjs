// Ventana fuera de la pantalla y sin foco: no molesta a quien esté usando la computadora.
import { app, BrowserWindow } from 'electron'

app.setPath('userData', process.env.HARNESS_DATA)
app.commandLine.appendSwitch('force-device-scale-factor', process.env.HARNESS_DPR ?? '1')
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion')
app.whenReady().then(async () => {
  const w = new BrowserWindow({
    show: false, x: -20000, y: -20000, width: 1300, height: 900, useContentSize: true, skipTaskbar: true, focusable: false, frame: false,
    webPreferences: { sandbox: true, contextIsolation: true, backgroundThrottling: false }
  })
  await w.loadFile(process.env.HARNESS_PAGE)
  w.showInactive()
})
app.on('window-all-closed', () => app.quit())
