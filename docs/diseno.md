# Diseño

Nombre: **Recortito**.

## Dos interfaces

| | Lite | Completa |
|---|---|---|
| Se abre con | `Win + Alt + X` | `Win + Alt + C` |
| Dónde aparece | Sobre la pantalla congelada | En una ventana normal |
| Para qué | Capturar, marcar algo y entregar | Editar a fondo, buscar, compartir y configurar |

Además hay atajos directos que capturan sin mostrar interfaz: `Win + Alt + Z` para elegir una región y `Win + Alt + V` para la pantalla completa. Son cuatro teclas seguidas, de lo más simple a lo más completo, y llevan `Win` porque los programas casi no la usan: un atajo global le quita la combinación a todos. Todos se pueden cambiar. En Mac, donde `⌘ ⇧ 3`, `4` y `5` son del sistema, la propuesta es `⌘ ⇧ 1` y `⌘ ⇧ 2`.

Las dos usan el mismo motor de edición: lo que se dibuja en Lite sigue siendo editable al pasar a Completa.

## Estilo de cada sistema

- **Windows 11:** Mica, acrílico, color de acento, tipografía y medidas de WinUI, con barra de título y acoplamiento de ventanas del sistema. En Windows 10 y con transparencia desactivada, fondos sólidos.
- **macOS:** Liquid Glass real en la barra Lite y en la barra lateral de Completa. Electron no lo ofrece, así que requiere un componente propio en Objective-C++ y una Mac para verificarlo. Hasta entonces se usa la transparencia clásica del sistema.
  - **La ventana Completa tiene otra estructura que en Windows**, según las guías de Apple para macOS 26: barra lateral de alto completo con los botones de la ventana adentro, y una barra de herramientas con el título, las acciones agrupadas en cápsulas y el buscador. En el editor, deshacer, compartir, guardar y copiar van en esa barra; las herramientas de dibujo, en la fila de abajo.
  - **Menú de la app** arriba de todo, en castellano, con los atajos de siempre (`⌘ ,`, `⌘ S`, `⇧ ⌘ Z`). Lo que no se puede usar en el momento sale atenuado. El ícono aparece en el Dock solo con la ventana abierta.
  - **Íconos:** SF Symbols, pedidos al sistema en el momento. No se incluyen en el paquete porque la licencia de Apple no lo permite; si falta alguno, se usa el de Fluent.
  - Los controles imitan los de Apple, pero no son nativos.

## Funciones, por etapas

**Etapa 1** es la primera versión. Las otras dos van después.

| Función | Etapa | Nota |
|---|---|---|
| Pantalla completa y monitor específico | 1 | |
| Región y mano alzada | 1 | |
| Ventana, aunque esté tapada | 1 | Sin la opción de quitar la barra de título, que pasa a la etapa 2 |
| Última región | 1 | |
| Temporizador | 1 | 3, 5 o 10 segundos |
| Incluir o excluir el cursor | 1 | |
| Captura con desplazamiento | 2 | Ya probada en páginas web de prueba; faltan otros programas |
| Elementos de interfaz | 2 | Ya probada la detección de botones y paneles |
| Captura periódica | 2 | |
| Formas, líneas, flechas y mano alzada | 1 | |
| Texto y globos | 1 | Sombra de texto en la etapa 2 |
| Resaltador, desenfoque y pixelado | 1 | Para datos sensibles, lo predeterminado es tapar con color sólido: lo pixelado a veces se puede recuperar |
| Numeración secuencial | 1 | |
| Recorte, tamaño y rotación | 1 | |
| Sellos | 1 | Seis íconos; emojis en la etapa 2 |
| Sombras, marcos, bordes redondeados y fondos | 2 | |
| Combinar imágenes y plantillas | 2 | |
| Mover o simplificar elementos (estilo Snagit) | 3 | Lo más incierto del listado |
| Texto desde la imagen (OCR) | 1 | Funciona sin internet |
| QR y códigos de barras | 1 | |
| Selector de color | 1 | HEX, RGB, HSL y CMYK |
| Lupa y mira de coordenadas | 1 | Durante la selección |
| Regla y transportador | 2 | |
| Acciones automáticas | 1 | Imprimir en la etapa 2 |
| Nombres automáticos | 1 | |
| PNG, JPG, BMP, GIF, TIFF y PDF | 1 | |
| Historial con búsqueda y etiquetas | 1 | También busca por el texto de la imagen |
| Atajos globales configurables | 1 | |
| Fijar en pantalla | 1 | |
| Imprimir y enviar por correo | 2 | |
| Subir y copiar el enlace | 1 | Servicios sin cuenta, ImgBB, S3 y archivos `.sxcu` |
| Enlaces con vencimiento | 1 | Según el servicio |
| Acortador | 1 | |
| Google Drive, OneDrive, Dropbox | 2 | Hay que registrar la app con cada proveedor |
| FTP, SFTP y WebDAV | 2 | |
| Búsqueda visual inversa | 2 | |
| Actualizaciones, novedades y versiones | 1 | Se activan al elegir el repositorio |
| Versión para macOS | 3 | Se instala y abre en una Mac; falta completar las pruebas |

## Decisiones técnicas

| Tema | Decisión | Por qué |
|---|---|---|
| Base | Electron y TypeScript | Un solo código para los dos sistemas. Captura una pantalla completa en unos 33 ms |
| Edición | Motor propio | Más liviano que las alternativas probadas y con control total del ocultado |
| Texto | Reconocedor de Windows, con Tesseract de respaldo | El de Windows es más rápido, pero Microsoft no garantiza su uso en este tipo de app |
| Subida | Servicios definidos como datos | Estos servicios cierran seguido y así se reemplazan sin rehacer la app |
| Licencia | MIT | Permite pedir la firma gratuita y no obliga a nada a quien la use |
