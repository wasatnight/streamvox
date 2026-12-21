# StreamVox para Windows

Descarga **StreamVox-0.2.0-beta.6-Windows-x64-Setup.exe** desde la [publicación de GitHub](https://github.com/wasatnight/streamvox/releases/tag/v0.2.0-beta.6). También puedes descargar **StreamVox-0.2.0-beta.6-Windows-x64-Setup.zip** y extraer el mismo instalador. El instalador beta no tiene firma de código de VoxTexto. Puedes cotejar el SHA-256 del archivo con el que acompaña la publicación.

## Probar la candidata 0.2.0-beta.7

La candidata se compila localmente para revisión. El artefacto es `StreamVox-0.2.0-beta.7-Windows-x64-Setup.exe`. Su archivo `.exe.sha256` contiene el hash verificable con `Get-FileHash -Algorithm SHA256`.

Para probar en esta PC antes de actualizar, cierra la ventana de la beta anterior y ejecuta `StreamVox.exe` desde la carpeta `app` que deja la compilación. Es la misma aplicación que empaqueta el instalador. Conserva el acceso a tus datos de StreamVox y usa el mismo puerto, así que ábrela con la instalación y el servicio de desarrollo cerrados. Para probar el instalador completo en paralelo con la instalación actual, usa otra cuenta de Windows o una máquina de prueba.

En la candidata, **Abrir registro** selecciona `desktop-startup.log`. En la misma carpeta, `launcher.log` contiene la salida de Python y de la preparación del runtime. Si el puerto 4783 está ocupado, StreamVox comprueba la identidad del servicio. Un proceso ajeno queda activo y puedes pulsar **Reintentar** cuando libere el puerto.

## Primera apertura

1. Ejecuta el instalador en Windows 10 (2004 o posterior) o Windows 11 x64 y abre **StreamVox** desde Inicio. Si falta WebView2 Runtime, instálalo desde la [página oficial de Microsoft](https://developer.microsoft.com/en-us/microsoft-edge/webview2/consumer) y vuelve a ejecutar el instalador. Si falta el runtime de Visual C++, lo descarga directamente desde Microsoft y verifica su firma digital antes de ejecutarlo. Se requiere Internet para esta descarga.
2. Mantén Internet activo mientras la app prepara los motores. El servicio usa solo el puerto local 4783. Si el servicio de desarrollo ya ocupa ese puerto, ciérralo antes de abrir la beta.
3. En **Biblioteca de voces**, filtra por **Piper**, busca `es-MX` e instala Ald o Claude. Pulsa **Escuchar** y luego **Usar voz**. Para Kokoro, instala primero el modelo base y, si deseas reducir el tiempo de síntesis, instala también FP32.
4. En **Panel de control**, escribe un mensaje simulado y activa **Reproducción automática**. Ajusta el **Nivel de salida de voz** hasta que el medidor registre señal sin saturación.

## Actualizar de beta.6 a beta.7

Consulta el [procedimiento de respaldo, actualización y recuperación](BETA7-UPDATE.md). La actualización se hace sobre beta.6 con la misma cuenta de Windows y conserva el directorio de datos de la aplicación. Los tokens de sesión de Twitch se vuelven a autorizar al reiniciar.

## Prueba con un directo

1. Configura Twitch en **Integraciones** con el ID de cliente de una aplicación pública de Twitch Developers. Usa exactamente `http://localhost:4783/v1/twitch/callback` como URL de redirección y autoriza el canal desde el navegador. [Pasos para Twitch y OBS](PLATFORMS.md).
2. Con StreamVox y OBS abiertos en la misma PC, elige **Escritorio** para reproducir por el audio del sistema o **OBS** para usar la fuente de navegador de StreamVox. Si usas esta última, verifica primero que aparezca **Fuente conectada**.
3. Abre **Modo Directo**, selecciona tu perfil y pulsa **Preparar directo**. Cuando la voz esté lista, prueba la salida y, si usas TikTok, las alertas de seguidor y regalo en OBS.
4. Envía un mensaje desde una cuenta del chat y comprueba en OBS o en una grabación que se oye una vez y al nivel esperado.

Cada PC prepara su runtime, descarga sus modelos y autoriza su sesión de Twitch. El ejecutable usa `%LOCALAPPDATA%\StreamVox` para los modelos, el runtime y el perfil de WebView2. Con los motores locales y sus modelos preparados, puedes usar la síntesis y el simulador sin Internet. Las integraciones con servicios remotos necesitan conexión. La sesión de Twitch se vuelve a autorizar después de cerrar y abrir la aplicación.

Para probar Kick, configura primero el gateway HTTPS. Para TikTok LIVE, abre TikFinity Desktop en la misma PC y activa el conector experimental. [Pasos para Kick y TikTok LIVE](PLATFORMS.md).

## Compilar la beta

Desde la raíz, con Node.js, PowerShell e Inno Setup 7 instalados, ejecuta `npm ci`. Después compila en Windows y elige una carpeta de salida separada de los archivos fuente.

```powershell
.\apps\desktop\windows\build.ps1 -WorkDir .runtime\windows-build -OutputDir .runtime\windows-release
```

El script empaqueta la interfaz, el servicio local, las dependencias del lanzador y los avisos. Los modelos se instalan desde la biblioteca. Puedes comparar el instalador generado con su SHA-256 complementario.

Para reutilizar una caché de compilación existente, agrega `-ToolsDir <carpeta>`. Con `-Offline`, el script usa los archivos de esa caché y muestra un error si falta alguno.

## WebView2 Runtime / WebView2 Runtime requirement

- **ES:** Si el instalador indica que falta WebView2 Runtime, sal del asistente, instálalo desde [Microsoft](https://developer.microsoft.com/en-us/microsoft-edge/webview2/consumer) y vuelve a ejecutar StreamVox Setup. Si ya está instalado, no hagas nada. El instalador de StreamVox no incluye ni descarga el iniciador de WebView2.
- **EN:** If setup reports that WebView2 Runtime is missing, exit Setup, install the Runtime from [Microsoft](https://developer.microsoft.com/en-us/microsoft-edge/webview2/consumer), then rerun StreamVox Setup. If the Runtime is present, no further action is needed. StreamVox Setup does not bundle or download the WebView2 bootstrapper.
- **Privacidad / Privacy:** Si SmartScreen está habilitado en WebView2, Microsoft Defender SmartScreen recopila y envía información a Microsoft. / When SmartScreen is enabled in WebView2, Microsoft Defender SmartScreen collects and sends information to Microsoft. [Aviso de privacidad de Microsoft / Microsoft Privacy Statement](https://aka.ms/privacy) · [Información sobre SmartScreen / SmartScreen details](https://learn.microsoft.com/en-us/microsoft-edge/privacy-whitepaper#smartscreen).
