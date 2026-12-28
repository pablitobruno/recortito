# Arquitectura

App de capturas para Windows y macOS. Electron 45, TypeScript estricto, Svelte 5 (runes). Sin módulos que necesiten compilador en Windows.

## Procesos y ventanas

| Pieza | Qué es |
|---|---|
| `src/main` | Proceso principal: captura, atajos, archivos, subida, historial, actualizaciones, ventanas |
| `src/main/recognize/worker.ts` | `utilityProcess`: Tesseract y códigos QR/barras, para no frenar la app |
| `src/preload/index.ts` | Puente único. Lista cerrada de canales |
| `src/renderer/overlay` | **Interfaz Lite**: una capa opaca por monitor con la pantalla congelada, barra, selección y edición rápida |
| `src/renderer/full` | **Interfaz Completa**: ventana normal con secciones |
| `src/renderer/pin` | Captura fijada siempre visible |
| `src/renderer/toast` | Aviso posterior a la captura |
| `src/renderer/editor` | Motor de edición común a Lite y Completa |
| `src/renderer/common` | Estilos, controles, íconos y acceso al puente |
| `src/shared` | Tipos, documento editable, configuración y canales. Sin Electron ni DOM |

`src/main/contracts.ts` define las interfaces entre módulos del proceso principal. Cada módulo exporta una función `createX(deps)`; solo `src/main/index.ts` los conecta.

## Reglas

1. **Píxeles físicos** en main y en toda geometría de captura. Se convierte a CSS solo al dibujar (`/ scaleFactor`).
2. **RGBA** en todos los contratos (`Pixels`). GDI y nativeImage usan BGRA: se convierte en el borde.
3. **La captura es lo primero** que ocurre al pulsar un atajo, antes de mostrar cualquier ventana.
4. Seguridad: `sandbox: true`, `contextIsolation: true`, sin `nodeIntegration`, CSP estricta, navegación y ventanas nuevas bloqueadas, y cada llamada valida que el emisor sea una ventana propia y que los argumentos tengan la forma esperada.
5. Nada sale de la computadora sin un permiso explícito que nombre el destino (`share.accepted`). Sin telemetría.
6. Ocultar es sólido por defecto. Si un documento tiene zonas ocultas y `history.keepOriginal` es falso, el disco recibe solo la imagen aplanada y, al cerrar la edición (`CaptureStore.release`), la copia en memoria también. Apagar `keepOriginal` aplana además lo que ya estaba guardado, y al abrir la app se termina lo que haya quedado a medias. El original se borra solo si la imagen final del disco se puede leer: si está dañada y no hay otra copia, se conserva y se avisa.
7. Los textos de la interfaz van en español rioplatense, sin mayúsculas en cada palabra. Los errores dicen qué pasó y qué hacer.
8. Estilo propio de cada sistema a partir de `Look`: los componentes no preguntan por la plataforma, usan variables CSS bajo `:root[data-platform]`, `[data-theme]` y `[data-material]`.
9. No copiar código de ShareX, Greenshot, Flameshot ni ksnip (GPL). Fuentes de Microsoft y Apple solo por nombre, nunca incluidas.
10. Sin botones que no hagan nada: lo que queda para otra etapa no aparece en la interfaz.

## Recorrido de una captura Lite

1. Atajo → `CaptureSession.start` toma todos los monitores, el puntero y la lista de ventanas. Cada ventana trae su dueña (`root`), para no contar un diálogo o un menú propio como algo que la tapa; las de Recortito que se ven van marcadas (`own`): cuentan para saber qué tapa a qué, pero no se eligen.
2. Cada capa recibe `overlay:begin`, pinta y avisa `overlay:painted`; recién ahí se muestra.
3. El usuario elige región, forma libre, ventana o monitor. La capa pasa a edición rápida sobre la misma pantalla.
   Una ventana tapada se copia aparte con PrintWindow, en otro hilo y con un plazo, porque Windows espera a que el otro programa conteste. Si no contesta, sale lo que se veía y el aviso lo dice.
4. `overlay:finish` entrega base, documento e imagen final. Main registra la captura, limpia y oculta las capas, y ejecuta las acciones.
5. "Abrir en Completa" es la acción `edit`: viaja el documento, así que lo dibujado sigue siendo editable. Antes de elegir, "Abrir Completa" cierra la captura sin entregar nada.
6. Con `history.readText`, `recognize/reader.ts` lee la captura un rato después, sin competir con la captura siguiente, y la búsqueda la encuentra por su texto.

Main cierra las capas con tres Esc seguidos aunque la página no responda; la página avisa con `overlay:alive` los que usó para otra cosa. `overlay:focus` pide el teclado cuando se empieza a editar en otro monitor. El aviso (`toast`) se muestra recién cuando la página dice con `toast:fit` cuánto ocupa.

Lo que se sube puede traer un enlace de borrado: cada uno queda en la tabla `removal` del historial, aunque la misma captura se suba varias veces. Si no hay historial donde guardarlo, el aviso lo ofrece para copiar.

`share.host` vacío quiere decir que todavía no se eligió un servicio. Si al subir falta elegirlo o completarlo, `app/host-choice.ts` retiene la subida y abre Compartir; `share:answer` la suelta y da el permiso, porque la página ya mostró quién recibe la imagen. Irse de Compartir o cerrar la ventana la cancela; que llegue otra captura, no. Las que esperaron juntas suben de a una y terminan en un solo aviso, con todos los enlaces. Las que no llegaron a subir y no están en el historial quedan esperando en el editor (`full:keep`). Los pasos de cada servicio están en `renderer/full/lib/guides.ts`.

Antes de cerrar la app o instalar una actualización, `app/leave.ts` le manda `full:leave` a Completa, que guarda lo pendiente y contesta con `app:leaving`; solo pregunta si algo se perdería. Para saberlo suma lo que ve la página (la captura abierta y las que esperan para abrirse) y lo que sabe main (`app:at-risk`: subidas en espera sin historial y cambios que el disco no dejó escribir). Después de cada respuesta vuelve a mirar, por si llegó otra. Una página colgada o caída no impide cerrar, y al apagar Windows no se pregunta.

`CaptureRef.stored` dice si la captura está en el historial. Si no, vive solo en memoria: el editor no la muestra como guardada y pregunta antes de dejarla con cambios que no se copiaron, guardaron ni subieron. Si la persona se queda, la que iba a abrirse espera en `session.waiting`, retenida en main con `capture:hold`, hasta que se abre o se descarta. Vaciar el historial no toca las que no están en él.

Si `settings.json` está dañado, o falta y ya hay historial, se usan los valores iniciales salvo dos que evitan borrar algo: `maxItems` al máximo y `keepOriginal` activado, con un aviso. Si existe pero no se puede leer, no se guarda historial ni se borra nada hasta poder leerlo: se vuelve a probar cada 2 segundos y antes de cada cambio.

Windows registra `Impr Pant` sin error pero no la entrega, y `Win + Mayús + S` ni se puede registrar. Con `replaceWindows`, `platform/win32/key-hook.ts` escucha el teclado (`WH_KEYBOARD_LL`) en un `utilityProcess`, retiene esas combinaciones y aprieta en su lugar F19, F18 o F17 con los mismos modificadores, que `hotkeys.ts` tiene registradas. Al entrar por un atajo registrado, Windows deja que la app tome el foco. Va en otro proceso porque el teclado de toda la computadora espera su respuesta. Si la app se cierra o se cae, el proceso termina y las teclas vuelven a Windows. No alcanza a los programas abiertos como administrador: ahí `Impr Pant` y `Win + Mayús + S` abren Recortes, y los demás atajos funcionan porque la combinación original también queda registrada. Mientras se graba un atajo, las teclas siguen reemplazadas y el grabador traduce la sustituta. La lista está en `shared/windows-keys.ts`.

Los objetos copiados en el editor de Completa siguen valiendo al volver de otro programa solo si `clipboard:stamp`, el número que Windows cambia con cada copia, sigue igual. Donde no hay número (`null`), se descartan.

Las páginas se sirven desde `app://recortito/<página>/index.html`; no hay `file://`. El preload guarda el último aviso de cada tipo que llegue antes de que la página escuche, así que main puede mandarlo apenas carga.

Captura directa: con `intent: 'direct'`, `fullscreen`, `monitor`, `window` y `last-region` se resuelven en main sin mostrar nada; `region` muestra la capa sin barra y termina al soltar el mouse. Después corre `settings.direct`.

## Pruebas

- `npm test`: Vitest. Las pruebas de `tests/editor` abren un Electron oculto, porque el dibujo necesita un canvas real, y `tests/main-core/win32.test.ts` crea ventanas propias muy lejos de los monitores para probar el motor de Windows.
- `npm run test:ui`: galería de controles en claro, oscuro y contraste alto.
- `npm run check`: tipos.
- `npm run e2e`: Playwright (`playwright-core`, `_electron`) contra la app compilada en una carpeta aparte. `npm run e2e -- lite` corre una sola parte. `tests/e2e/fotos.mjs` saca fotos de cada pantalla, `tests/e2e/pantalla-real.mjs` mide una captura con el motor real, `tests/e2e/monitores-reales.mjs` comprueba posición, medida y píxeles en cada monitor conectado, con capas transparentes, `tests/e2e/teclas-reales.cjs` prueba el reemplazo de teclas con F16 y `tests/e2e/empaquetada.mjs` comprueba `dist/win-unpacked`.
- Variables que solo valen con la app sin empaquetar: `RECORTITO_USERDATA` (carpeta de datos), `RECORTITO_FAKE_SCREEN` (pantalla sintética, nunca la real: `1` copia las medidas de tus monitores y `1920x1200@1.25,1600x1000@1` inventa uno por cada `ancho x alto @ escala`), `RECORTITO_OFFSCREEN=1` (las ventanas se muestran 10.000 píxeles a la izquierda y sin robar el foco, sin ícono en la bandeja y con atajos en memoria que se disparan con `__app.registrar.press('Super+Alt+X')`). Con cualquiera de ellas main expone `globalThis.__app` con los servicios.
