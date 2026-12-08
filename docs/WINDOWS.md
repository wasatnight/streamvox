# StreamVox 0.2.0 beta 6 para Windows

Descarga **StreamVox-0.2.0-beta.6-Windows-x64-Setup.exe** desde la [publicación de GitHub](https://github.com/wasatnight/streamvox/releases/tag/v0.2.0-beta.6). También puedes descargar **StreamVox-0.2.0-beta.6-Windows-x64-Setup.zip** y extraer el mismo instalador. El instalador beta no tiene firma de código de VoxTexto. Puedes cotejar el SHA-256 del archivo con el que acompaña la publicación.

## Primera apertura

1. Ejecuta el instalador en Windows 10 (2004 o posterior) o Windows 11 x64 y abre **StreamVox** desde Inicio. Si falta WebView2 o el runtime de Visual C++, el asistente ejecuta el instalador oficial de Microsoft.
2. Mantén Internet activo mientras la app prepara los motores. El servicio usa solo el puerto local 4783. Si el servicio de desarrollo ya ocupa ese puerto, ciérralo antes de abrir la beta.
3. En **Biblioteca de voces**, filtra por **Piper**, busca `es-MX` e instala Ald o Claude. Pulsa **Escuchar** y luego **Usar voz**. Para Kokoro, instala primero el modelo base y, si deseas reducir el tiempo de síntesis, instala también FP32.
4. En **Panel de control**, escribe un mensaje simulado y activa **Reproducción automática**. Ajusta el **Nivel de salida de voz** hasta que el medidor registre señal sin saturación.

Para actualizar desde la beta.5, ejecuta el nuevo instalador sobre la instalación existente. El asistente puede cerrar la aplicación para reemplazar sus archivos. Abre StreamVox de nuevo al terminar.

## Prueba con un directo

1. Configura Twitch en **Integraciones** con el ID de cliente de una aplicación pública de Twitch Developers. Usa exactamente `http://localhost:4783/v1/twitch/callback` como URL de redirección y autoriza el canal desde el navegador. [Pasos para Twitch y OBS](PLATFORMS.md).
2. Con StreamVox y OBS abiertos en la misma PC, elige **Escritorio** para reproducir por el audio del sistema o **OBS** para usar la fuente de navegador de StreamVox. Si usas esta última, verifica primero que aparezca **Fuente conectada**.
3. Abre **Modo Directo**, selecciona tu perfil y pulsa **Preparar directo**. Cuando la voz esté lista, prueba la salida y, si usas TikTok, las alertas de seguidor y regalo en OBS.
4. Envía un mensaje desde una cuenta del chat y comprueba en OBS o en una grabación que se oye una vez y al nivel esperado.

Cada PC descarga sus propios modelos y autoriza su sesión de Twitch. El ejecutable guarda los modelos, el runtime y el perfil de WebView2 en `%LOCALAPPDATA%\StreamVox`. Si falla la preparación puedes usar **Reintentar** y **Abrir registro**. Las credenciales de Twitch se vuelven a autorizar después de cerrar y abrir la aplicación.

Para probar Kick, configura primero el gateway HTTPS. Para TikTok LIVE, abre TikFinity Desktop en la misma PC y activa el conector experimental. [Pasos para Kick y TikTok LIVE](PLATFORMS.md).

## Compilar la beta

Desde la raíz, con Node.js, PowerShell e Inno Setup 7 instalados, ejecuta `npm ci`. Después compila en Windows y elige una carpeta de salida separada de los archivos fuente.

```powershell
.\apps\desktop\windows\build.ps1 -WorkDir .runtime\windows-build -OutputDir .runtime\windows-release
```

El script empaqueta la interfaz, el servicio local, las dependencias del lanzador y los avisos. Los modelos se instalan desde la biblioteca. Puedes comparar el instalador generado con su SHA-256 complementario.
