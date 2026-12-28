# Privacidad

Recortito trabaja en tu computadora. No tiene cuentas, no junta estadísticas de uso y no manda informes de errores. Nadie del proyecto recibe tus capturas ni sabe que usás la app.

## Qué queda guardado en tu computadora

| Qué | Dónde | Cómo se controla |
|---|---|---|
| Las imágenes que guardás | La carpeta que elijas; al principio, dentro de Imágenes | Son archivos comunes: los borrás vos |
| El historial: imagen, miniatura, fecha, nombre de la aplicación, título de la ventana, etiquetas, rutas y enlaces, también los que sirven para borrar lo subido | Carpeta de datos de la app | Se puede desactivar, limitar o borrar, entero o de a una captura. Guarda las últimas 500 si no cambiás el límite |
| El texto que aparece en cada captura, para poder buscarla | En el mismo historial | Se puede desactivar por separado |
| La configuración | Carpeta de datos de la app | Se cambia en Configuración |
| Las claves de tus servicios de subida | Carpeta de datos de la app, cifradas por Windows o por el Llavero de macOS | Si el sistema no puede cifrarlas, no se guardan |
| Un registro de errores | Carpeta de datos de la app | No incluye imágenes ni el texto capturado. Puede incluir rutas de archivos |

Si el historial se daña, la app recupera las imágenes en uno nuevo y deja el dañado en la carpeta de datos. Lo borra la próxima vez que el historial abra bien, o antes si ocultás o borrás algo.

La carpeta de datos es `%APPDATA%\Recortito` en Windows y `~/Library/Application Support/Recortito` en macOS. El historial y las imágenes no están cifrados: quien pueda entrar a tu usuario puede verlos.

**Si ocultás algo en una captura**, el historial guarda solo la imagen final y descarta la original, salvo que actives "conservar el original". Si después lo desactivás, también se borran los originales que ya estaban guardados. La excepción es una imagen final dañada: ahí se conserva la original, para no perder la captura, y la app te avisa. Si la configuración se daña o se pierde, esa opción queda activada para no borrar nada, y también te avisa: desactivala si no la querés. El bloque sólido borra lo que tapa. El pixelado y el desenfoque son estéticos: a veces se puede reconstruir lo que había debajo.

El texto y los códigos QR se leen sin conexión, con el lector de Windows o con el que viene incluido. Mientras se lee, la imagen puede pasar unos instantes por la carpeta temporal del sistema; después se borra.

En Mac, cada captura pasa unos instantes por esa misma carpeta, porque la toma una herramienta de macOS; después se borra.

Lo que copiás queda en el portapapeles, a la vista de otros programas. Si tenés activado el historial del portapapeles de Windows o su sincronización, Microsoft puede guardarlo según tu configuración.

## Cuándo se conecta a internet

Solo en estos casos:

1. **Cuando subís una captura.** Viene marcado tmpfiles.org, pero la primera vez la app te muestra todos y podés elegir otro. Antes de usar cada uno, la app dice a dónde va la imagen y espera tu permiso. El servicio recibe la imagen, el nombre del archivo y tu dirección IP. El nombre es el que configuraste para guardar, por ejemplo con la fecha y la hora, pero sin el título de la ventana ni el programa. El servicio se rige por sus propias condiciones. Los destinos incluidos son tmpfiles.org, BasePic, Olrite, Catbox, ImgBB (con tu clave) y tu propio almacenamiento compatible con S3. También podés importar otros.
2. **Cuando acortás un enlace**, si activás esa opción. El acortador (is.gd o da.gd) recibe el enlace y tu dirección IP, no la imagen.
3. **Cuando busca actualizaciones.** Consulta la página pública de versiones en GitHub, que recibe tu dirección IP y la fecha. La app no manda ningún identificador propio. Viene activado: consulta poco después de abrir la app y cada 6 horas. En Windows, la versión instalada también baja la actualización; la portátil y la de Mac solo avisan. Se puede desactivar en Configuración.
4. **Cuando abrís un enlace**, que se abre en tu navegador.

Quien tenga el enlace de una captura subida puede verla. Con tmpfiles.org no se puede borrar antes de que venza; con BasePic y Olrite sí, con el enlace de borrado que queda en el historial; con Catbox no la vas a poder borrar, y sigue publicada hasta que pasen 2 años sin que nadie la abra.

## Permisos

- **macOS:** Grabación de pantalla, porque sin eso no se puede capturar.
- **Windows:** ninguno especial. No necesita ser administrador. Si activás "Reemplazar los atajos de Windows", Windows le consulta a la app cada tecla que apretás mientras está abierta. La app solo la compara con esas combinaciones: no guarda ni envía lo que escribís. Viene desactivado.

## Borrar todo

En Windows, el desinstalador pregunta si también querés borrar el historial, la configuración y las claves. La versión portátil no tiene desinstalador y usa la misma carpeta que la instalada: para borrar todo, desactivá el inicio con el sistema si lo usabas, salí de la app y borrá `%APPDATA%\Recortito` y el archivo que bajaste. En macOS, borrá la carpeta de datos después de quitar la app. Las imágenes que guardaste en tu carpeta de capturas no se tocan, y lo que hayas subido sigue en el servicio que elegiste.
