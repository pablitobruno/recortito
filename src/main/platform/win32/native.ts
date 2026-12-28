// Enlaces a Win32. Este archivo solo se importa en Windows: cargar user32.dll falla en otros sistemas.
import koffi from 'koffi'

const user = koffi.load('user32.dll')
const gdi = koffi.load('gdi32.dll')
const dwm = koffi.load('dwmapi.dll')
const kernel = koffi.load('kernel32.dll')
const shcore = koffi.load('shcore.dll')

export type Handle = bigint
export interface WinRect { left: number; top: number; right: number; bottom: number }
export interface CursorInfo { cbSize: number; flags: number; hCursor: Handle | null; pt: { x: number; y: number } }
export interface IconInfo { fIcon: number; xHotspot: number; yHotspot: number; hbmMask: Handle | null; hbmColor: Handle | null }

const RECT = koffi.struct('TJ_RECT', { left: 'int32', top: 'int32', right: 'int32', bottom: 'int32' })
const POINT = koffi.struct('TJ_POINT', { x: 'int32', y: 'int32' })
const CURSORINFO = koffi.struct('TJ_CURSORINFO', { cbSize: 'uint32', flags: 'uint32', hCursor: 'void *', pt: POINT })
koffi.struct('TJ_ICONINFO', { fIcon: 'int32', xHotspot: 'uint32', yHotspot: 'uint32', hbmMask: 'void *', hbmColor: 'void *' })
const MONITORINFO = koffi.struct('TJ_MONITORINFO', { cbSize: 'uint32', rcMonitor: RECT, rcWork: RECT, dwFlags: 'uint32' })
const ENUMPROC = koffi.proto('int TJ_ENUMPROC(void *h, intptr_t l)')

export const CURSORINFO_SIZE = koffi.sizeof(CURSORINFO)
export const MONITORINFO_SIZE = koffi.sizeof(MONITORINFO)

export const n = {
  GetDC: user.func('void *GetDC(void *h)'),
  ReleaseDC: user.func('int ReleaseDC(void *h, void *dc)'),
  CreateCompatibleDC: gdi.func('void *CreateCompatibleDC(void *dc)'),
  CreateCompatibleBitmap: gdi.func('void *CreateCompatibleBitmap(void *dc, int w, int h)'),
  SelectObject: gdi.func('void *SelectObject(void *dc, void *o)'),
  DeleteObject: gdi.func('int DeleteObject(void *o)'),
  DeleteDC: gdi.func('int DeleteDC(void *dc)'),
  SetStretchBltMode: gdi.func('int SetStretchBltMode(void *dc, int mode)'),
  StretchBlt: gdi.func('int StretchBlt(void *d, int x, int y, int w, int h, void *s, int sx, int sy, int sw, int sh, uint32 rop)'),
  BitBlt: gdi.func('int BitBlt(void *d, int x, int y, int w, int h, void *s, int sx, int sy, uint32 rop)'),
  GetDIBits: gdi.func('int GetDIBits(void *dc, void *bmp, uint32 start, uint32 lines, _Out_ void *bits, _Inout_ void *bmi, uint32 usage)'),
  SetDIBits: gdi.func('int SetDIBits(void *dc, void *bmp, uint32 start, uint32 lines, void *bits, void *bmi, uint32 usage)'),
  GetObjectW: gdi.func('int GetObjectW(void *h, int c, _Out_ void *b)'),

  GetCursorInfo: user.func('int GetCursorInfo(_Inout_ TJ_CURSORINFO *ci)'),
  GetIconInfo: user.func('int GetIconInfo(void *h, _Out_ TJ_ICONINFO *ii)'),
  DrawIconEx: user.func('int DrawIconEx(void *dc, int x, int y, void *ico, int w, int h, uint32 step, void *br, uint32 flags)'),
  GetSystemMetricsForDpi: user.func('int GetSystemMetricsForDpi(int i, uint32 dpi)'),
  GetDpiForSystem: user.func('uint32 GetDpiForSystem()'),

  MonitorFromPoint: user.func('void *MonitorFromPoint(TJ_POINT p, uint32 flags)'),
  GetMonitorInfoW: user.func('int GetMonitorInfoW(void *m, _Inout_ TJ_MONITORINFO *mi)'),
  GetDpiForMonitor: shcore.func('int GetDpiForMonitor(void *m, int type, _Out_ uint32 *x, _Out_ uint32 *y)'),

  EnumWindows: user.func('EnumWindows', 'int', [koffi.pointer(ENUMPROC), 'intptr_t']),
  IsWindow: user.func('int IsWindow(void *h)'),
  IsWindowVisible: user.func('int IsWindowVisible(void *h)'),
  IsIconic: user.func('int IsIconic(void *h)'),
  IsHungAppWindow: user.func('int IsHungAppWindow(void *h)'),
  GetAncestor: user.func('void *GetAncestor(void *h, uint32 which)'),
  GetDpiForWindow: user.func('uint32 GetDpiForWindow(void *h)'),
  SendMessageTimeoutW: user.func('intptr_t SendMessageTimeoutW(void *h, uint32 msg, uintptr_t w, intptr_t l, uint32 flags, uint32 ms, void *result)'),
  GetClipboardSequenceNumber: user.func('uint32 GetClipboardSequenceNumber()'),
  GetForegroundWindow: user.func('void *GetForegroundWindow()'),
  SetForegroundWindow: user.func('int SetForegroundWindow(void *h)'),
  GetWindowTextW: user.func('int GetWindowTextW(void *h, _Out_ void *buf, int n)'),
  GetClassNameW: user.func('int GetClassNameW(void *h, _Out_ void *buf, int n)'),
  GetWindowRect: user.func('int GetWindowRect(void *h, _Out_ TJ_RECT *r)'),
  GetWindowLongPtrW: user.func('int64 GetWindowLongPtrW(void *h, int i)'),
  GetLayeredWindowAttributes: user.func('int GetLayeredWindowAttributes(void *h, void *key, _Out_ uint8 *alpha, _Out_ uint32 *flags)'),
  GetWindowThreadProcessId: user.func('uint32 GetWindowThreadProcessId(void *h, _Out_ uint32 *pid)'),
  DwmRect: dwm.func('DwmGetWindowAttribute', 'int32', ['void *', 'uint32', koffi.out(koffi.pointer(RECT)), 'uint32']),
  DwmU32: dwm.func('DwmGetWindowAttribute', 'int32', ['void *', 'uint32', koffi.out(koffi.pointer('uint32')), 'uint32']),
  PrintWindow: user.func('int PrintWindow(void *h, void *dc, uint32 flags)'),
  OpenProcess: kernel.func('void *OpenProcess(uint32 a, int i, uint32 pid)'),
  CloseHandle: kernel.func('int CloseHandle(void *h)'),
  QueryFullProcessImageNameW: kernel.func('int QueryFullProcessImageNameW(void *h, uint32 f, _Out_ void *b, _Inout_ uint32 *n)')
}

/** Todas las ventanas de primer nivel, de arriba hacia abajo. */
export function enumWindows(): Handle[] {
  const out: Handle[] = []
  const cb = koffi.register((h: Handle) => { out.push(h); return 1 }, koffi.pointer(ENUMPROC))
  try { n.EnumWindows(cb, 0) } finally { koffi.unregister(cb) }
  return out
}
