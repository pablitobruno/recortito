# macOS: qué hay y qué falta

**La versión para Mac se publica desde la 0.2.0.** El 2026-12-28 se instaló un .dmg descargado en una Mac con chip Apple y sus pruebas salieron bien. En las Mac de GitHub, con macOS 26, se miraron la interfaz, el menú y el Dock con una pantalla inventada. No quedó anotado cada punto de la [lista de abajo](#qué-probar-primero), que conviene recorrer entera antes de los cambios grandes. Falta probar en macOS 14 y 15, y las capturas en una Mac Intel. Cómo se publica está en [publicar.md](publicar.md#macos).

## Qué debería funcionar

| Parte | Cómo | Estado |
|---|---|---|
| Interfaz, editor, historial, exportación, subida | El mismo código que en Windows, con otra estructura en la ventana Completa | La interfaz se miró en una Mac; el resto se probó solo en Windows |
| Permiso de pantalla | El aviso del sistema, que Electron pide con `desktopCapturer`, y uno propio que explica los pasos | Probado en una Mac con chip Apple |
| Captura | `/usr/sbin/screencapture`; si falla, `desktopCapturer` de Electron | Probada en una Mac con chip Apple |
| Lista de ventanas | `osascript` con `CGWindowListCopyWindowInfo` | Sin probar |
| Texto | Tesseract incluido, con español e inglés | Probado solo en Windows |
| Atajos | `globalShortcut` de Electron; no necesita permisos | Probados en una Mac con chip Apple, sin anotar cada combinación |
| Paquete | dmg y zip, arm64 y x64, firma ad-hoc | Los dos dmg se arman, su firma se verificó y los dos abren. El zip no se compiló |
| Menú de la app, Dock e íconos del sistema | `src/main/app/menu.ts`, `dock.ts` y `symbols.ts` | Probado en una Mac de GitHub con chip Apple |
| Liquid Glass | Módulo en [native/mac](../native/mac/README.md); mientras tanto se usa `vibrancy` | Sin compilar ni conectar a la app |
| Ícono | `build/icon.icns` | Generado en Windows, sin abrir en una Mac |

En macOS no se usa koffi: `electron-builder.yml` lo deja afuera de ese paquete.

## Limitaciones conocidas

- **Firma ad-hoc.** El permiso de grabación de pantalla se pierde en cada versión y no hay actualización automática: la app solo avisa y abre la página de descarga. Se resuelve con Apple Developer Program ([publicar.md](publicar.md)).
- **"Capturar ventana activa"** toma la primera ventana ajena de la lista del sistema, que viene de adelante hacia atrás. Falta comprobar que sea la que tenía el foco.
- **⌘⇧3, ⌘⇧4 y ⌘⇧5** son de macOS hasta que se desmarcan en Ajustes del Sistema → Teclado → Funciones rápidas de teclado → Capturas de pantalla.
- **Atajo ocupado.** macOS puede decir que un atajo se registró aunque ya lo use otra app. Por eso existe la prueba de "apretalo ahora".
- **Aviso periódico.** Desde macOS 15, el sistema vuelve a preguntar cada tanto si la app puede ver la pantalla. No se puede evitar.

- **Novedades.** En Mac no se muestran los puntos del CHANGELOG que nombran a Windows, `Win +` o `Impr Pant` (`forMac`, en `src/shared/novedades.ts`). Lo que sea solo de Windows tiene que decirlo.

## Cómo conseguir el .dmg

**Publicado.** En la [última versión](https://github.com/pablitobruno/recortito/releases/latest). Lo que sigue es para probar cambios antes de publicarlos.

**Desde GitHub.** `mac.yml` lo arma en una Mac de GitHub. Corre al subir una rama que empiece con `mac/`. Cuando el archivo esté en `main`, también desde *Actions → mac → Run workflow*. No publica nada: los archivos quedan 14 días en la página de la corrida, y para bajarlos hay que iniciar sesión en GitHub.

- `Recortito-chip-Apple-…` es para Mac con chip Apple (M1 o posterior), y `Recortito-Intel-…` para las Intel. Los que terminan en `macos-26` y `macos-26-intel` tienen lo mismo: cambia la máquina que los armó.
- Si GitHub no tiene una Mac libre, cancela la espera a los 15 minutos. Se repite con *Re-run failed jobs*.

**En una Mac.** Con Node.js 22.18 o posterior: `npm ci`, `npm run electron:install` y `npm run dist:mac`. Queda en `dist/`.

## Pendientes vistos en la primera corrida

- **Texto del editor:** en renglones largos y letra grande, el cursor puede quedar hasta 2 px corrido respecto de las letras. Los cortes de renglón coinciden y la imagen no cambia, así que se acepta.
- **Pruebas:** las cuatro de `tests/editor/fixed.test.ts` piden una escala del 150 % que esa Mac no aplicó, y la de rendimiento mide la velocidad de la máquina.

La corrida también deja, en `prueba-…`, fotos de cada sección en claro y oscuro tomadas en esa Mac (`tests/e2e/fotos-mac.mjs`).

- **Pantalla completa:** la Mac Intel de GitHub no la admite, ni con una ventana vacía. Cerrar la ventana mientras entra en pantalla completa se probó solo con una simulación.

## Cómo abrirla sin firma de Apple

1. Arrastrá Recortito a Aplicaciones y abrila. macOS la va a bloquear.
2. Andá a Ajustes del Sistema → Privacidad y seguridad y elegí *Abrir igualmente*.
3. Si macOS ofrece moverla a la papelera, cancelá y repetí el paso 2.
4. Hacé una captura. Cuando pida permiso, activá Recortito en Privacidad y seguridad → Grabación de pantalla, y volvé a abrirla. Si no está en la lista, agregala con el botón **+**.

Si después de actualizar captura solo el fondo de pantalla, quitá Recortito de esa lista y volvé a agregarla. También sirve `tccutil reset ScreenCapture app.recortito.desktop` en Terminal.

## Qué probar primero

En este orden, porque cada punto necesita los anteriores:

1. **Que abra**, y aparezca el ícono en la barra de menús. El del Dock tiene que estar solo mientras la ventana Completa está abierta.
2. **El permiso:** en la primera captura tiene que aparecer el aviso de macOS y, además, el de la app. Recortito tiene que figurar en la lista de Ajustes y andar después de activarla. Mirá que los dos avisos queden a la vista y no se tapen.
3. **Una captura completa** en pantalla Retina: el tamaño en píxeles tiene que ser el doble del tamaño en puntos y verse nítida.
4. **El color:** capturá un rojo, un verde y un azul puros. Si el rojo sale azul, hay un error de orden de canales; si salen apagados, falta convertir el perfil de color.
5. **La capa de Lite:** tiene que tapar la barra de menús y verse sobre una app a pantalla completa, sin salir en la captura. Probalo con la ventana Completa abierta y cerrada, y que en los dos casos respondan Esc, ⌘C y el texto que escribas.
6. **El puntero** en su lugar, incluido y excluido, también cerca de los bordes de la pantalla.
7. **Elegir una ventana**, incluso tapada por otra.
8. **Dos monitores** con distinta escala.
9. **Atajos**, con otra app adelante. Con la ventana Completa adelante, cada atajo tiene que capturar una sola vez.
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
