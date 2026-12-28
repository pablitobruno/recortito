# Liquid Glass para macOS

> **Estado: sin compilar, sin probar y sin conectar a la app.** Se escribió en Windows a partir de la documentación de Apple. Ningún archivo de `src/` lo importa, `package.json` no lo compila y no va en el instalador. Hasta que se pruebe en una Mac, la versión de macOS usa `vibrancy` de Electron.

Electron 45 no ofrece Liquid Glass: solo `vibrancy`, que es el material anterior. Este módulo agrega las dos superficies donde el vidrio importa:

| Función | Qué hace |
|---|---|
| `attachBar` | Barra Lite: botones nativos dentro de un `NSGlassEffectView`, encima de la página de la capa congelada |
| `openPanel` | Barra posterior a la captura: un `NSPanel` que no activa la app ni toma el teclado |
| `update`, `close` | Cambia los botones o quita la barra |
| `isSupported` | `true` desde macOS 26 |

El contrato completo está en `index.d.ts`. Usa solo API pública de AppKit. No se agrega vidrio en el lienzo, el historial ni la configuración: Apple lo reserva para la capa de controles.

## Cómo compilarlo

Hace falta una Mac con Xcode 26 o posterior. Con el SDK de macOS 27 se activa además la respuesta del vidrio al puntero (`effectIsInteractive`).

```sh
cd native/mac
npx node-gyp rebuild --target=45.8.2 --dist-url=https://electronjs.org/headers --arch=arm64
```

Queda en `build/Release/mac_glass.node`. Para Intel, repetir con `--arch=x64`. Usa Node-API, así que no hay que recompilarlo con cada versión de Electron.

## Qué verificar primero en una Mac

En este orden, porque los tres primeros pueden cambiar el diseño:

1. **Que compile sin advertencias**, sobre todo las de disponibilidad de versiones.
2. **La barra Lite sobre la captura congelada**: que el vidrio tome la imagen de la página, que se vea activo, que reciba los clics y que la página conserve el teclado (Escape, flechas).
3. **El panel posterior**: que el primer clic funcione sin activar Recortito ni sacar el foco de la otra app, en macOS 26 y 27. Como nunca es la ventana activa, el vidrio se puede ver más esmerilado: los textos se tienen que leer igual sobre fondos claros, oscuros y cargados. Si no se leen, usar ahí `NSVisualEffectView` con material `HUDWindow` y estado activo.
4. **Tamaño**: `NSGlassEffectContainerView` y `NSGlassEffectView` tienen que ocupar el ancho calculado con `fittingSize`, y la barra tiene que ajustarse con `update`.
5. **Aspecto de los botones**: que el principal sea el único con color, que el elegido se distinga por el relleno y no solo por el color, y que no aparezca vidrio sobre vidrio.
6. **Sombra**: si el panel sin borde muestra una sombra cuadrada, poner `hasShadow = NO`.
7. **Varios monitores** con distinta escala, y sobre apps a pantalla completa.
8. **Accesibilidad**: VoiceOver, Reducir transparencia y Aumentar contraste.
9. **Cierre**: `close` desde el propio `onAction`, cerrar la ventana de Electron con la barra puesta y salir de la app, sin caídas.
10. **Uso de GPU de WindowServer** en una pantalla 5K, con la barra visible y después de cerrarla.

## Para conectarlo después

- Cargarlo solo en el proceso principal, dentro de un `try`: si falta o falla, seguir con `vibrancy`.
- Usar `look.material = 'glass'` solo si cargó e `isSupported()` es `true`.
- Una única lista de acciones para la barra HTML y la nativa, así no se separan.
- En `electron-builder.yml`, los `.node` ya quedan fuera del `asar`; hay que incluir el archivo y firmarlo con la misma identidad que la app.
- Agregar una vista a la ventana de Electron no es una función documentada: volver a probar en cada versión mayor.
