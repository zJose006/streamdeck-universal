# StreamDeck Universal

[English](README.md) · **Español**

Aplicación gratuita para Windows que da una segunda vida a los paneles de teclas con pantalla de marcas como Mars Gaming, Ajazz o Mirabox.

![Ventana principal con un perfil de ejemplo](docs/capturas/principal.png)

**[Descargar la última versión](https://github.com/zJose006/streamdeck-universal/releases/latest)** · **[Dar feedback](https://github.com/zJose006/streamdeck-universal/issues/new/choose)**

> Es una primera versión. Solo está probada con un **Mars Gaming MSD-ONE**. Si tienes otro modelo, tu experiencia ayuda mucho.

## Por qué existe

Los paneles «chinos» tipo stream deck suelen ser buen hardware con un programa abandonado: pocas opciones, sin novedades y sin forma de añadir lo que te falta. Esta app nació porque el programa de mi Mars Gaming MSD no me dejaba hacer lo que quería.

**No pretende suplantar la app de Elgato ni la de ninguna otra marca.** Es un proyecto personal, sin relación con Elgato, Corsair, Mars Gaming, Ajazz, Mirabox ni los demás fabricantes y programas que se mencionan. Sus nombres y logotipos son de sus dueños. Si tienes un Stream Deck de Elgato, su app oficial es la opción recomendada.

## Qué ofrece

- **Solo las categorías que usas:** la ventana **Categorías…** activa o quita cada programa, con buscador y filtros. Los programas vienen desactivados.
- **Acciones propias:** abrir apps y webs, atajos de teclado, escribir texto, ratón, funciones de Windows, audios, cuenta atrás, cronómetro, reloj y uso del PC.
- **Multiacción:** varios pasos con una sola tecla.
- **Spotify y Discord en segundo plano:** la tecla muestra el estado real, como el tipo de aleatorio o si el micro está silenciado.
- **OBS:** grabar, emitir, repetición, escenas y modo estudio; mostrar u ocultar fuentes, cambiar su volumen, activar filtros, capturar la imagen y ver los fotogramas perdidos.
- **Soundpad:** lanza tus sonidos sin asignarles teclas del teclado.
- **Perfil según el programa:** al abrir VS Code, Photoshop o el navegador, el panel cambia solo. En los demás programas usa tu perfil por defecto, y también puedes dejar un perfil fijo.
- **Perfiles ya hechos** para 30 programas, además de OBS y Soundpad.
- **Uso desde el móvil:** convierte tu teléfono en otro panel, en la misma red.
- **Plugins de Stream Deck** (`.streamDeckPlugin`) que traigan un `.exe` o JavaScript de Node. Los que son una página HTML no funcionan.
- **Buscador de plugins:** busca e instala los plugins de Stream Deck que sus autores publican en GitHub. No todos funcionan aquí y nadie los ha revisado.
- **Iconos** que se animan al pulsar, y tus propias imágenes o GIF.

## Para qué se puede usar

| Uso | Ejemplo |
|---|---|
| **Directos y grabaciones** | Cambiar de escena, grabar, silenciar el micro y lanzar un sonido |
| **Trabajo** | Atajos de tu editor, hoja de cálculo o programa de diseño, siempre a la vista |
| **Música** | Controlar Spotify sin salir de lo que estás haciendo |
| **Llamadas** | Silenciar el micro de Discord y ver si está abierto |
| **Juegos** | Atajos y plugins compatibles |

## Capturas

Las capturas usan datos de ejemplo. La app está en español e inglés: arranca en inglés y puedes pasarla a español en **Settings** (el engranaje de arriba).

| Menú radial para añadir acciones | Programas con teclas ya hechas |
|---|---|
| ![Menú radial con las categorías](docs/capturas/radial.png) | ![Menú radial con los programas activados](docs/capturas/radial-programas.png) |

| Ajustes de una tecla | OBS |
|---|---|
| ![Panel de ajustes de una tecla de Soundpad](docs/capturas/ajustes.png) | ![Perfil de OBS con escenas y fuentes](docs/capturas/obs.png) |

| Spotify | En el móvil |
|---|---|
| ![Perfil de Spotify](docs/capturas/spotify.png) | <img src="docs/capturas/movil.png" alt="El perfil de Spotify en un móvil" width="260"> |

| Categorías | Ajustes de la app |
|---|---|
| ![Ventana para activar y quitar categorías](docs/capturas/categorias.png) | ![Ventana de ajustes con la versión](docs/capturas/opciones.png) |

## Requisitos

- **Windows 10 u 11 de 64 bits.** No hay versión para Mac ni Linux.
- **Unos 400 MB** de espacio en disco.
- **Un panel compatible o un móvil.** Sin ninguno puedes abrirla y configurarla, pero no pulsar teclas físicas.
- Solo si los usas: OBS 30.1 o posterior, Soundpad de Steam, o Spotify y Discord de escritorio en español o inglés.

### Aparatos

| Estado | Modelos |
|---|---|
| **Probado** | Mars Gaming MSD-ONE (USB `0B00:1000`) |
| **Reconocidos, sin probar** | Mars Gaming MSD-TWO y otra versión del MSD-ONE; Ajazz AKP153 y AKP03; Mirabox HSV293S y N3; Mad Dog GK150K; Risemode Vision 01; Soomfon; Redragon SS-551; otros de la tabla `MODELS` de [src/device.js](src/device.js); Stream Deck de Elgato |

Las ruedas giratorias no se usan. En algunos modelos, como el MSD-ONE probado, el panel avisa al pulsar pero no al soltar, así que «mantener pulsado» no funciona en ellos.

## Instalación

1. Descarga `StreamDeck-Universal-Setup-….exe` desde [la última versión](https://github.com/zJose006/streamdeck-universal/releases/latest).
2. Ábrelo y sigue los pasos. Windows puede mostrar «Windows protegió su PC», porque el instalador no está firmado: mira [¿Por qué me avisa Windows?](#por-qué-me-avisa-windows). Si te fías de esta página, pulsa **Más información > Ejecutar de todas formas**.
3. Conecta el panel y abre **StreamDeck Universal**.
4. Haz clic en una tecla vacía y elige una acción.

**Si usas MARS GAMING MSD:** mientras esta app está abierta, cierra la de Mars Gaming de forma forzada, porque las dos no pueden escribir en el aparato a la vez. No la desinstala. Para volver a ella, pulsa **Salir del todo** en esta. Si usas el programa de otra marca, ciérralo tú antes.

La X esconde la ventana y la app sigue junto al reloj. Para cerrarla, usa **Salir del todo**.

**Actualizar:** desde la 0.3.0, la app se actualiza en **Ajustes > Buscar actualizaciones**. Si tienes una anterior, descarga el instalador una última vez.

### ¿Por qué me avisa Windows?

**La ventana azul «Windows protegió su PC»** es SmartScreen. No significa que haya encontrado un virus. Sale por dos motivos:

- **El instalador no tiene firma digital.** Windows muestra «Editor desconocido». Los certificados para firmar suelen pagarse cada año, y este es un proyecto gratuito.
- **Lo ha descargado poca gente.** SmartScreen se guía por la reputación, y cada versión nueva empieza de cero.

**Si tu antivirus da el nombre de una amenaza**, es otro aviso distinto. Puede ser un falso positivo, porque la app hace cosas que también hacen los programas dañinos:

- Envía pulsaciones de teclado y clics de ratón: así funcionan los atajos.
- Cierra otros programas: el de Mars Gaming y los que elijas en **Cerrar app**.
- Ejecuta un script de PowerShell, [`apps.ps1`](src/apps.ps1), para leer y controlar Spotify y Discord.
- Puede arrancar con Windows, solo si lo activas.

No apagues el antivirus ni añadas una excepción solo porque lo diga esta página. Antes:

1. Comprueba que lo descargaste de [las versiones de este repositorio](https://github.com/zJose006/streamdeck-universal/releases).
2. Compara la huella del archivo con el SHA-256 que hay al final de las notas de la versión. En PowerShell, desde la carpeta de la descarga:

   ```powershell
   Get-FileHash .\StreamDeck-Universal-Setup-*.exe
   ```

3. Si quieres una segunda opinión, sube el archivo a [VirusTotal](https://www.virustotal.com).
4. [Abre un aviso](https://github.com/zJose006/streamdeck-universal/issues/new/choose) con el nombre de la amenaza y tu antivirus.

Si la huella no coincide, borra el archivo. Si sigues con dudas, no lo instales: puedes revisar el código y arrancar la app desde él, como se explica abajo.

Microsoft Defender no encontró amenazas en el instalador de la 0.3.2 al analizarlo el 22 de diciembre de 2026. Es un solo antivirus en un día concreto, no una garantía.

### Desde el código

Necesitas [Node.js](https://nodejs.org) 22 o posterior.

```
git clone https://github.com/zJose006/streamdeck-universal.git
cd streamdeck-universal
npm install
npm start
```

`npm test` pasa las pruebas y `npm run dist` crea el instalador en `dist/`.

## Conectar OBS y el móvil

**OBS**
1. En OBS, abre **Herramientas > Ajustes del servidor WebSocket**, activa el servidor y deja el puerto 4455.
2. En la app, añade una tecla de la categoría **OBS** y escribe la contraseña en sus ajustes.

La tecla **Emitir**, y detener una grabación, piden un segundo toque antes de 2 segundos. Puedes quitarlo en los ajustes de cada tecla; dentro de una multiacción no se pide.

**Móvil**
1. Pulsa el icono del teléfono, arriba, y activa la conexión.
2. Escanea el código QR con el móvil en la misma red. Usa Safari en iPhone y Chrome en Android.

## Privacidad y seguridad

- La app no tiene cuentas, ni telemetría, ni servidor propio. Los plugins que instales pueden conectarse a internet por su cuenta.
- El buscador de plugins solo se conecta a GitHub al abrirlo o al instalar un plugin desde él.
- La app instalada pregunta a GitHub una vez al día si hay una versión nueva. Solo la descarga si pulsas **Actualizar**.
- Los perfiles y ajustes se guardan en `%APPDATA%\StreamDeck Universal`.
- La contraseña de OBS se guarda cifrada por Windows. El texto de **Escribir texto** no: no lo uses para contraseñas.
- La conexión con el móvil está apagada de serie. Va protegida por la clave del enlace, pero **sin cifrar**: úsala solo en redes de confianza y no compartas el enlace.
- Un plugin es un programa que se ejecuta en tu PC. Instala solo los que conozcas.

## Feedback

[Abre un aviso](https://github.com/zJose006/streamdeck-universal/issues/new/choose) para contar un fallo, proponer una idea o decir si tu panel funciona. Puedes escribir en español o en inglés. Lo más útil ahora mismo es saber **qué modelos funcionan**. No incluyas contraseñas ni el enlace del móvil en las capturas.

## Créditos

- El protocolo USB se escribió a partir de lo documentado en [mirajazz](https://github.com/4ndv/mirajazz) y [opendeck-akp153](https://github.com/4ndv/opendeck-akp153).
- Los Stream Deck de Elgato usan [@elgato-stream-deck/node](https://github.com/Julusian/node-elgato-stream-deck) (MIT).
- Los iconos son de [Lucide](https://lucide.dev) (ISC, en `src/ui/ICONS-LICENSE.txt`).
- Los logos de programas son de [gilbarbara/logos](https://github.com/gilbarbara/logos), [Simple Icons](https://simpleicons.org), [Devicon](https://devicon.dev), [Skill Icons](https://github.com/tandpfun/skill-icons) y [vscode-icons](https://github.com/vscode-icons/vscode-icons) (CC0 y MIT, en `src/ui/logos/LICENSE.txt`). Son marcas de sus dueños.
- Hecha con [Electron](https://www.electronjs.org) y con ayuda de Claude Code.

## Licencia

[MIT](LICENSE): puedes usar, modificar y repartir el código si conservas el aviso de copyright. Las bibliotecas, los iconos y los plugins de terceros tienen sus propias licencias. StarDeck y otros plugins no van incluidos.
