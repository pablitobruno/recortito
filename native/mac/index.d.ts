// SIN COMPILAR Y SIN USAR TODAVÍA. Ver README.md.
// Tipos de mac_glass.node, el módulo nativo que dibuja Liquid Glass de verdad. Solo lo puede llamar el proceso principal.

export interface BarItem {
  /** Lo que recibe onAction. */
  id: string
  /** Nombre accesible y ayuda al pasar el puntero; en el botón principal, también su texto. */
  label: string
  /** SF Symbol. Se lee del sistema en ejecución, nunca se copia a la app. */
  symbol: string
  /** Variante rellena para el estado elegido, por ejemplo "camera.fill". */
  selectedSymbol?: string
  /** Una sola por barra: es la única con color de acento y con texto. */
  primary?: boolean
  selected?: boolean
  disabled?: boolean
  /** Deja 12 pt antes de este botón para separar grupos. */
  startsGroup?: boolean
}

export interface MacGlass {
  /** true desde macOS 26. En versiones anteriores hay que usar la opción `vibrancy` de Electron. */
  isSupported(): boolean

  /**
   * Barra Lite: vidrio encima de la página de una ventana de Electron, abajo y al centro, a 24 pt del borde.
   * @param handle BrowserWindow.getNativeWindowHandle()
   * @param items JSON de BarItem[]
   * @returns número para update y close
   */
  attachBar(handle: Buffer, items: string, onAction: (id: string) => void): number

  /**
   * Barra posterior a la captura: NSPanel que no activa la app ni le saca el teclado a la que se está usando.
   * x, y: centro del borde superior, en las coordenadas de `screen` de Electron (origen arriba a la izquierda).
   */
  openPanel(x: number, y: number, items: string, onAction: (id: string) => void): number

  /** Reemplaza los botones; la barra se ajusta al nuevo ancho. */
  update(bar: number, items: string): void

  /** Quita la barra. Llamarla siempre antes de cerrar la ventana de Electron. Un número ya cerrado se ignora. */
  close(bar: number): void
}

declare const macGlass: MacGlass
export default macGlass
