# StreamVox by VoxTexto

**StreamVox 0.2.0-beta.6 · Windows 10/11 x64** · [Descargar instalador (.exe)](https://github.com/wasatnight/streamvox/releases/download/v0.2.0-beta.6/StreamVox-0.2.0-beta.6-Windows-x64-Setup.exe) · [Descargar en ZIP](https://github.com/wasatnight/streamvox/releases/download/v0.2.0-beta.6/StreamVox-0.2.0-beta.6-Windows-x64-Setup.zip) · [Ver la publicación y su SHA-256](https://github.com/wasatnight/streamvox/releases/tag/v0.2.0-beta.6)

**DEL CHAT A LA VOZ.** Tu comunidad nunca había sonado así.

Estudio local de voz para streamers. Lee el chat de Twitch, Kick, TikTok LIVE y el simulador, aplica las reglas de moderación y reproduce la voz con Kokoro, Piper, Web Speech o una API de voz local compatible. Usa el escritorio o la fuente de navegador de OBS como salida. Azure Speech está disponible para muestras manuales. La interfaz Violeta Líquida está disponible en español e inglés.

[Read the English README](README.en.md) · [Arquitectura](ARCHITECTURE.md) · [Hoja de ruta](ROADMAP.md) · [Instalación](docs/INSTALL.md)

## StreamVox en acción

Vista previa del rediseño en `main`. El GIF muestra 13 segundos de chat simulado de Twitch, Kick y TikTok LIVE en una pantalla vertical. Kokoro lee la cola y el medidor muestra la señal.

![GIF del chat, la cola de voz y el medidor de audio en funcionamiento](docs/media/streamvox-demo-chat.gif)

### Panel de control

![Panel de control en una pantalla vertical con el chat, la cola y el reproductor visibles](docs/media/streamvox-panel-chat.png)

### Modo Directo

![Preparación de perfiles, conexiones y pruebas de voz y alertas en Modo Directo](docs/media/streamvox-modo-directo.png)

### Mezclador de audio

![Controles de volumen, silencio y medidores separados para el escritorio y OBS](docs/media/streamvox-mezclador.png)

## Beta para Windows

Descarga el archivo **Setup.exe** de [StreamVox 0.2.0 beta 6](https://github.com/wasatnight/streamvox/releases/tag/v0.2.0-beta.6) para Windows 10/11 de 64 bits. La primera apertura necesita Internet para preparar los motores. [Guía de Windows](docs/WINDOWS.md).

## Prueba rápida

1. Abre [la portada local](http://127.0.0.1:5173/) o [el estudio](http://127.0.0.1:5173/#studio).
2. En **Biblioteca de voces**, escucha a Dora para español y a Bella para inglés. Si el modelo no está instalado, inicia primero el servicio y pulsa **Instalar modelo**. Puedes elegir también las voces locales que ofrezca tu navegador.
3. En **Panel de control**, escribe un mensaje o pulsa **Generar chat**. Envía `!discord` para ver el motivo de moderación.
4. Pulsa **Reproducir cola**. Puedes pausar, saltar y activar el silencio de emergencia desde el reproductor.
5. En **Moderación** y **Ajustes y perfiles**, cambia reglas y guarda un perfil. Tus preferencias sobreviven a recargas.

## Ejecutar localmente

Desde la carpeta de este repositorio, con Node.js 22.12 o posterior:

```powershell
npm ci
npm run dev
```

Para Kokoro, con Python 3.12, abre una segunda terminal en la misma carpeta:

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r services/tts/requirements.txt
.\.venv\Scripts\python.exe services/tts/streamvox.py
```

Si el entorno virtual ya existe, ejecuta solo la última línea. El servicio escucha en `127.0.0.1:4783`. Instala o elimina los pesos desde la biblioteca. Activa el audio con un clic inicial en los controles de la aplicación. Consulta cómo [instalar Piper y conectar las APIs de voz](docs/INSTALL.md).

[Configura Twitch, Kick, TikTok LIVE y OBS](docs/PLATFORMS.md) desde Integraciones. Kick requiere un gateway HTTPS y TikTok LIVE usa TikFinity Desktop en modo experimental. La ejecución de desarrollo con Tauri requiere Rust, MSVC y WebView2.

El código propio se ofrece bajo [Apache-2.0](LICENSE). Consulta [créditos y licencias](THIRD_PARTY_NOTICES.md) para componentes y modelos.
