// utilityProcess: cambia combinaciones que Windows no entrega (Impr Pant, Win+Mayús+S) por teclas que sí se pueden registrar.
// Va aparte porque Windows le consulta cada tecla y la espera: si main estuviera ocupado, se trabaría el teclado de toda la computadora.
// Solo compara la tecla con la lista: no guarda, no registra ni envía lo que se escribe.
import koffi from 'koffi'
import type { Swap } from '../../app/key-swap'

const user = koffi.load('user32.dll'), kernel = koffi.load('kernel32.dll')
const HOOKPROC = koffi.proto('intptr_t TJ_HOOKPROC(int code, uintptr_t w, void *l)')
const MSG = koffi.struct('TJ_MSG', { hwnd: 'void *', message: 'uint32', wParam: 'uintptr_t', lParam: 'intptr_t', time: 'uint32', x: 'int32', y: 'int32', extra: 'uint32' })
const w = {
  SetHook: user.func('SetWindowsHookExW', 'void *', ['int', koffi.pointer(HOOKPROC), 'void *', 'uint32']),
  Next: user.func('intptr_t CallNextHookEx(void *h, int code, uintptr_t w, void *l)'),
  Peek: user.func('PeekMessageW', 'int', [koffi.out(koffi.pointer(MSG)), 'void *', 'uint32', 'uint32', 'uint32']),
  Wait: user.func('uint32 MsgWaitForMultipleObjects(uint32 n, void *handles, int all, uint32 ms, uint32 mask)'),
  Post: user.func('int PostThreadMessageW(uint32 thread, uint32 msg, uintptr_t w, intptr_t l)'),
  KeyState: user.func('int16 GetAsyncKeyState(int vk)'),
  SendInput: user.func('uint32 SendInput(uint32 n, void *inputs, int size)'),
  Module: kernel.func('void *GetModuleHandleW(void *name)'),
  OpenProcess: kernel.func('void *OpenProcess(uint32 access, int inherit, uint32 pid)'),
  Thread: kernel.func('void *GetCurrentThread()'),
  ThreadId: kernel.func('uint32 GetCurrentThreadId()'),
  Priority: kernel.func('int SetThreadPriority(void *t, int p)')
}
const WH_KEYBOARD_LL = 13, WM_KEYDOWN = 0x100, WM_SYSKEYDOWN = 0x104, WM_APP = 0x8000
const SYNCHRONIZE = 0x100000, INFINITE = 0xffffffff, QS_ALLINPUT = 0x4ff, HIGHEST = 2
/** La primera repetición de una tecla apretada tarda como mucho un segundo. Más tarde es otra pulsación, aunque no se haya visto soltarla. */
const REPEAT_MS = 1100

const [pid, list] = process.argv.slice(-2)
const swaps = JSON.parse(list!) as Swap[]
const targets = new Map(swaps.map(s => [s.mods << 8 | s.vk, s.to]))
const watched = new Set(swaps.map(s => s.vk))
const held = new Map<number, number>()
const thread = w.ThreadId() as number

const isDown = (vk: number): boolean => ((w.KeyState(vk) as number) & 0x8000) !== 0
/** Los mismos bits que usa RegisterHotKey. */
const mods = (): number => (isDown(0x12) ? 1 : 0) | (isDown(0x11) ? 2 : 0) | (isDown(0x10) ? 4 : 0) | (isDown(0x5b) || isDown(0x5c) ? 8 : 0)

/** Aprieta y suelta la tecla sustituta. Los modificadores ya los tiene apretados la persona. */
function press(vk: number): void {
  const size = 40, b = Buffer.alloc(size * 2)
  for (const at of [0, size]) { b.writeUInt32LE(1, at); b.writeUInt16LE(vk, at + 8) }
  b.writeUInt32LE(2, size + 12)
  w.SendInput(2, b, size)
}

/** Devuelve true si la tecla se retiene. */
function key(message: number, vk: number): boolean {
  if (message !== WM_KEYDOWN && message !== WM_SYSKEYDOWN) return held.delete(vk)
  const now = performance.now(), last = held.get(vk)
  if (last !== undefined && now - last < REPEAT_MS) { held.set(vk, now); return true }
  const to = targets.get(mods() << 8 | vk)
  if (to === undefined) { held.delete(vk); return false }
  held.set(vk, now)
  // Dentro de esta consulta el teclado está esperando: la tecla nueva sale recién al volver
  w.Post(thread, WM_APP, to, 0)
  return true
}

const callback = koffi.register((code: number, message: number | bigint, info: unknown): number | bigint => {
  if (code === 0) {
    const vk = koffi.decode(info, 'uint32') as number
    if (watched.has(vk) && key(Number(message), vk)) return 1
  }
  return w.Next(null, code, message, info) as number | bigint
}, koffi.pointer(HOOKPROC))

function run(): never {
  // Si la app se cae, este proceso no puede quedar comiéndose teclas
  const parent = w.OpenProcess(SYNCHRONIZE, 0, Number(pid)) as bigint | null
  if (!parent) process.exit(2)
  const handles = Buffer.alloc(8), msg: { message?: number; wParam?: number | bigint } = {}
  handles.writeBigUInt64LE(BigInt(parent))
  for (;;) {
    if (w.Wait(1, handles, 0, INFINITE, QS_ALLINPUT) === 0) process.exit(0)
    while (w.Peek(msg, null, 0, 0, 1)) if (msg.message === WM_APP) press(Number(msg.wParam))
  }
}

w.Priority(w.Thread(), HIGHEST)
if (!w.SetHook(WH_KEYBOARD_LL, callback, w.Module(null), 0)) process.exit(3)
process.parentPort.postMessage('ready')
// De acá no se vuelve: el hilo queda esperando teclas. La pausa deja salir el aviso.
setTimeout(run, 20)
