# StreamVox para Windows

Descarga [StreamVox 0.2.0-beta.8.1 para Windows 10/11 x64](https://github.com/wasatnight/streamvox/releases/tag/v0.2.0-beta.8.1). La publicación incluye el EXE, los archivos fuente y el manifiesto SHA-256. El EXE carece de firma Authenticode. Para actualizar desde beta.8, cierra StreamVox y ejecuta el nuevo instalador sobre la instalación existente.

## Primera apertura

1. Ejecuta el instalador y abre **StreamVox** desde Inicio. Si falta WebView2, obtén el runtime de [Microsoft](https://developer.microsoft.com/en-us/microsoft-edge/webview2/consumer).
2. Mantén Internet activo mientras se prepara el servicio. La beta.8 guarda el perfil en **%LOCALAPPDATA%\StreamVox-VoicePreview**, usa el puerto **4793** y se instala en paralelo con las ediciones anteriores.
3. En **Biblioteca de voces**, instala una voz de **Piper** y pulsa **Escuchar**. Para configurar ElevenLabs, el chat y OBS, sigue el [tutorial de conexión](CONNECT.md).

Si ya usas la beta.8 de prueba, cierra su ventana antes de ejecutar el nuevo instalador. El [procedimiento histórico de beta.6 a beta.7](BETA7-UPDATE.md) documenta esa actualización anterior.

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
