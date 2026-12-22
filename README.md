<div align="center">

# 🎙️ StreamVox

**by VoxTexto**

**DEL CHAT A LA VOZ.** Tu comunidad nunca había sonado así.

Estudio local de voz para streamers de **Twitch, Kick y TikTok LIVE**.<br />
Lee el chat en directo o desde el simulador, aplica reglas de moderación y reproduce los mensajes con **Piper**, **Web Speech**, una **API de voz local compatible** o **ElevenLabs** con autorización y presupuesto por directo. Elige entre el audio de escritorio y la fuente de navegador de **OBS**.

[![Versión v0.2.0-beta.8](https://img.shields.io/badge/release-v0.2.0--beta.8-8A2BE2?style=for-the-badge)](https://github.com/wasatnight/streamvox/releases/tag/v0.2.0-beta.8)
[![Windows 10 y 11 de 64 bits](https://img.shields.io/badge/Windows-10%2F11%20x64-0078D6?style=for-the-badge&logo=windows)](https://github.com/wasatnight/streamvox/releases/download/v0.2.0-beta.8/StreamVox-VoicePreview-0.2.0-beta.8-Windows-x64-Setup.exe)
[![Licencia GPLv3](https://img.shields.io/badge/Licencia-GPL--3.0-blue?style=for-the-badge)](LICENSE)

[📥 Descargar instalador (.exe)](https://github.com/wasatnight/streamvox/releases/download/v0.2.0-beta.8/StreamVox-VoicePreview-0.2.0-beta.8-Windows-x64-Setup.exe) · [📦 Código fuente ZIP](https://github.com/wasatnight/streamvox/releases/download/v0.2.0-beta.8/StreamVox-VoicePreview-0.2.0-beta.8-Source.zip) · [🔐 Publicación y SHA-256](https://github.com/wasatnight/streamvox/releases/tag/v0.2.0-beta.8)

[🇺🇸 Read the English README](README.en.md) · [🏗️ Arquitectura](ARCHITECTURE.md) · [🗺️ Hoja de ruta](ROADMAP.md) · [📖 Tutorial de conexión](docs/CONNECT.md)

<br />

<img src="docs/media/streamvox-demo-chat.gif" width="620" alt="StreamVox en acción con el chat, la cola de voz y el medidor en una pantalla vertical" />

*Demostración del diseño Charcoal / Glass Portrait, grabada en una beta anterior.*

</div>

---

## ✨ Características principales

- 🗣️ **Motores de voz flexibles.** Usa Piper en tu PC, las voces locales de Web Speech o una API de voz local compatible. ElevenLabs permite muestras y lectura del chat. Azure Speech ofrece muestras manuales.
- 🌐 **Chat multiplataforma y simulador.** Reúne el chat de Twitch, Kick y TikTok LIVE en una misma cola. Prueba tus ajustes sin iniciar un directo con el simulador.
- 🛡️ **Moderación en tiempo real.** Filtra comandos como `!discord` y aplica tus reglas antes de leer los mensajes. El chat muestra el motivo de cada bloqueo.
- 🎚️ **Escritorio y OBS.** Elige la salida de voz y ajusta el volumen y el silencio de cada canal desde el mezclador. Incluye medidores de señal y un botón de silencio de emergencia.
- 🎨 **Charcoal / Glass Portrait y Modo Directo.** La interfaz está disponible en español e inglés y se adapta a pantallas horizontales y verticales. Guarda perfiles y prepara la voz, revisa las conexiones y prueba las alertas antes de transmitir.

---

## 📸 Capturas de pantalla

| Panel de control | Modo Directo | Mezclador de audio |
| :---: | :---: | :---: |
| [![Panel de control en una pantalla vertical](docs/media/streamvox-panel-chat.png)](docs/media/streamvox-panel-chat.png) | [![Preparación de perfiles y conexiones en Modo Directo](docs/media/streamvox-modo-directo.png)](docs/media/streamvox-modo-directo.png) | [![Mezclador de audio con canales para escritorio y OBS](docs/media/streamvox-mezclador.png)](docs/media/streamvox-mezclador.png) |
| *Chat, cola y reproductor visibles en pantalla vertical.* | *Perfiles, conexiones y pruebas de voz y alertas.* | *Volumen, silencio y medidores por salida.* |

---

## 🪟 Beta para Windows (10/11 x64)

El instalador público corresponde a beta.8 y ofrece muestras manuales de ElevenLabs. Esta rama contiene beta.8.1 para [prueba local de ElevenLabs en directo](docs/ELEVENLABS-LIVE.md).

1. Descarga el [instalador 0.2.0-beta.8](https://github.com/wasatnight/streamvox/releases/download/v0.2.0-beta.8/StreamVox-VoicePreview-0.2.0-beta.8-Windows-x64-Setup.exe) y abre **StreamVox** desde Inicio.
2. Mantén Internet activo en la primera apertura para preparar el servicio local. La beta.8 usa su propio perfil y se instala en paralelo con las ediciones anteriores.
3. Consulta los [requisitos de Windows](docs/WINDOWS.md) y el [tutorial de conexión](docs/CONNECT.md).

### ⚡ Prueba rápida

1. Abre el estudio. Si usas Vite, puedes entrar desde el [estudio local](http://127.0.0.1:5183/#studio).
2. En **Biblioteca de voces**, instala una voz de **Piper** y pulsa **Escuchar**, o abre la sección de **ElevenLabs** para probar una voz de tu cuenta.
3. En **Panel de control**, escribe un mensaje o pulsa **Generar chat**. Envía `!discord` para ver cómo se muestra un bloqueo.
4. Pulsa **Reproducir cola**. Puedes pausar, saltar mensajes o activar el silencio de emergencia desde el reproductor.
5. Personaliza los filtros en **Moderación** y guarda tu configuración en **Ajustes y perfiles**.

---

## 🔌 Integraciones

Configura las conexiones desde **Integraciones** dentro de la aplicación.

- **Twitch** recibe el chat mediante EventSub tras autorizar tu cuenta.
- **Kick** requiere un gateway HTTPS.
- **TikTok LIVE** usa TikFinity Desktop en modo experimental.
- **OBS** recibe el audio en una fuente de navegador al seleccionarlo como salida.

[Conecta ElevenLabs, TikFinity, Twitch y Kick paso a paso](docs/CONNECT.md) · [Plataformas y salidas](docs/PLATFORMS.md)

Para enviar chat a ElevenLabs necesitas tu propia clave, una voz admitida por tu cuenta y un saldo verificable. Puedes volver a Piper desde la cola. [Leer el chat con ElevenLabs](docs/ELEVENLABS-LIVE.md)

---

## 🛠️ Ejecutar localmente

### Requisitos

- **Node.js 22.12 o posterior** para la interfaz.
- **Python 3.12** para el servicio de voz.
- **Rust, MSVC y WebView2** si vas a ejecutar el cliente de desarrollo con Tauri en Windows.

### 1. Iniciar la interfaz

Desde la raíz del repositorio, ejecuta estos comandos en PowerShell.

```powershell
npm ci
npm run dev
```

### 2. Iniciar el servicio de voz

Abre una segunda terminal en la misma carpeta.

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r services/tts/requirements.txt -r services/tts/requirements-piper.txt
.\.venv\Scripts\python.exe services/tts/streamvox.py
```

Si `.venv` ya tiene las dependencias instaladas, basta con ejecutar la última línea. El servicio escucha en `127.0.0.1:4793`. Mantén las dos terminales abiertas y activa el audio desde los controles del estudio. Puedes instalar o quitar modelos en **Biblioteca de voces**. [Instalación de Piper y APIs de voz](docs/INSTALL.md).

---

## 📄 Licencia

La distribucion integrada de StreamVox by VoxTexto se ofrece bajo [GPL-3.0-only](LICENSE). El codigo original de nuestra autoria conserva tambien su licencia [Apache-2.0](LICENSE-APACHE). Los componentes, motores y modelos de terceros mantienen sus propias licencias y condiciones de uso. Consulta los [avisos de terceros](THIRD_PARTY_NOTICES.md) y la [disponibilidad del codigo fuente](SOURCE_AVAILABILITY.md).
