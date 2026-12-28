# macOS: qué hay y qué falta

**Nada de esto se ejecutó en una Mac.** El código se escribió a partir de documentación, desde Windows. Antes de publicarlo hay que probarlo en una computadora real. Por eso `release.yml` compila solo para Windows; cómo volver a sumar Mac está en [publicar.md](publicar.md#macos).

## Qué debería funcionar

| Parte | Cómo | Estado |
|---|---|---|
| Interfaz, editor, historial, exportación, subida | El mismo código que en Windows | Probado solo en Windows |
| Captura | `/usr/sbin/screencapture`; si falla, `desktopCapturer` de Electron | Sin probar |
| Lista de ventanas | `osascript` con `CGWindowListCopyWindowInfo` | Sin probar |
| Texto | Tesseract incluido, con español e inglés | Probado solo en Windows |
| Atajos | `globalShortcut` de Electron; no necesita permisos | Sin probar |
| Paquete | dmg y zip, arm64 y x64, firma ad-hoc | Configuración controlada contra el esquema; nunca se compiló |
| Liquid Glass | Módulo en [native/mac](../native/mac/README.md); mientras tanto se usa `vibrancy` | Sin compilar ni conectar a la app |
| Ícono | `build/icon.icns` | Generado en Windows, sin abrir en una Mac |

En macOS no se usa koffi: `electron-builder.yml` lo deja afuera de ese paquete.

## Limitaciones conocidas

- **Firma ad-hoc.** El permiso de grabación de pantalla se pierde en cada versión y no hay actualización automática: la app solo avisa y abre la página de descarga. Se resuelve con Apple Developer Program ([publicar.md](publicar.md)).
- **"Capturar ventana activa"** toma la primera ventana ajena de la lista del sistema, que viene de adelante hacia atrás. Falta comprobar que sea la que tenía el foco.
- **⌘⇧3, ⌘⇧4 y ⌘⇧5** son de macOS hasta que se desmarcan en Ajustes del Sistema → Teclado → Funciones rápidas de teclado → Capturas de pantalla.
- **Atajo ocupado.** macOS puede decir que un atajo se registró aunque ya lo use otra app. Por eso existe la prueba de "apretalo ahora".
- **Aviso periódico.** Desde macOS 15, el sistema vuelve a preguntar cada tanto si la app puede ver la pantalla. No se puede evitar.

## Cómo abrirla sin firma de Apple

1. Arrastrá Recortito a Aplicaciones y abrila. macOS la va a bloquear.
2. Andá a Ajustes del Sistema → Privacidad y seguridad y elegí *Abrir igualmente*.
3. Si macOS ofrece moverla a la papelera, cancelá y repetí el paso 2.
4. Cuando pida permiso, activá Recortito en Privacidad y seguridad → Grabación de pantalla, y volvé a abrirla.

Si después de actualizar captura solo el fondo de pantalla, quitá Recortito de esa lista y volvé a agregarla. También sirve `tccutil reset ScreenCapture app.recortito.desktop` en Terminal.

## Qué probar primero

En este orden, porque cada punto necesita los anteriores:

1. **Que abra**, y aparezca el ícono en la barra de menús, sin ícono en el Dock.
2. **El permiso:** sin permiso tiene que explicar qué hacer, y andar después de darlo.
3. **Una captura completa** en pantalla Retina: el tamaño en píxeles tiene que ser el doble del tamaño en puntos y verse nítida.
4. **El color:** capturá un rojo, un verde y un azul puros. Si el rojo sale azul, hay un error de orden de canales; si salen apagados, falta convertir el perfil de color.
5. **La capa de Lite:** tiene que tapar la barra de menús y verse sobre una app a pantalla completa, sin salir en la captura.
6. **El puntero** en su lugar, incluido y excluido, también cerca de los bordes de la pantalla.
7. **Elegir una ventana**, incluso tapada por otra.
8. **Dos monitores** con distinta escala.
9. **Atajos**, con otra app adelante.
10. **Copiar, guardar, fijar, leer texto y leer un QR.**
11. **Pasar de una versión a otra:** qué se conserva y qué no.

Versiones a cubrir: 14, 15, 26 y 27. La 27 corre solo en Apple silicon, así que la compilación x64 sirve hasta la 26.

## Ícono para Liquid Glass

`build/icono/capas` tiene tres capas SVG de 1024 px, cuadradas y sin máscara, sombras ni brillos: `1-fondo`, `2-seleccion` y `3-tijera`. En una Mac con Xcode 26 o posterior:

1. Abrí Icon Composer y arrastrá las tres capas, una por grupo, con el fondo abajo.
2. Mirá cómo queda en las variantes predeterminada, oscura, transparente y tintada.
3. Guardalo como `build/icon.icon`.
4. En `electron-builder.yml`, poné `icon: build/icon.icon` en `mac` y `icon: build/icon.icns` en `dmg`, que no lo hereda.

Hasta entonces se usa `build/icon.icns`, con el dibujo plano.
