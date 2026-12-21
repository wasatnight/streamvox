<div align="center">

# 🎙️ StreamVox

**by VoxTexto**

**DEL CHAT A LA VOZ.** Tu comunidad nunca había sonado así.

Estudio local de voz para streamers de **Twitch, Kick y TikTok LIVE**.<br />
Lee el chat en directo o desde el simulador, aplica reglas de moderación y reproduce los mensajes con **Kokoro**, **Piper**, **Web Speech** o una **API de voz local compatible**. Elige entre el audio de escritorio y la fuente de navegador de **OBS**.

[![Versión v0.2.0-beta.6](https://img.shields.io/badge/release-v0.2.0--beta.6-8A2BE2?style=for-the-badge)](https://github.com/wasatnight/streamvox/releases/tag/v0.2.0-beta.6)
[![Windows 10 y 11 de 64 bits](https://img.shields.io/badge/Windows-10%2F11%20x64-0078D6?style=for-the-badge&logo=windows)](https://github.com/wasatnight/streamvox/releases/download/v0.2.0-beta.6/StreamVox-0.2.0-beta.6-Windows-x64-Setup.exe)
[![Licencia GPLv3](https://img.shields.io/badge/Licencia-GPL--3.0-blue?style=for-the-badge)](LICENSE)

[📥 Descargar instalador (.exe)](https://github.com/wasatnight/streamvox/releases/download/v0.2.0-beta.6/StreamVox-0.2.0-beta.6-Windows-x64-Setup.exe) · [📦 Descargar en ZIP](https://github.com/wasatnight/streamvox/releases/download/v0.2.0-beta.6/StreamVox-0.2.0-beta.6-Windows-x64-Setup.zip) · [🔐 Publicación y SHA-256](https://github.com/wasatnight/streamvox/releases/tag/v0.2.0-beta.6)

[🇺🇸 Read the English README](README.en.md) · [🏗️ Arquitectura](ARCHITECTURE.md) · [🗺️ Hoja de ruta](ROADMAP.md) · [📖 Instalación](docs/INSTALL.md)

<br />

<img src="docs/media/streamvox-demo-chat.gif" width="620" alt="StreamVox en acción con el chat, la cola de voz y el medidor en una pantalla vertical" />

*Vista previa del rediseño en `main`. El GIF muestra 13 segundos de chat simulado de Twitch, Kick y TikTok LIVE en pantalla vertical. Kokoro lee la cola y el medidor muestra la señal.*

</div>

---

## ✨ Características principales

- 🗣️ **Motores de voz flexibles.** Usa Kokoro y Piper en tu PC, las voces locales de Web Speech o una API de voz local compatible. Azure Speech está disponible para muestras manuales.
- 🌐 **Chat multiplataforma y simulador.** Reúne el chat de Twitch, Kick y TikTok LIVE en una misma cola. Prueba tus ajustes sin iniciar un directo con el simulador.
- 🛡️ **Moderación en tiempo real.** Filtra comandos como `!discord` y aplica tus reglas antes de leer los mensajes. El chat muestra el motivo de cada bloqueo.
- 🎚️ **Escritorio y OBS.** Elige la salida de voz y ajusta el volumen y el silencio de cada canal desde el mezclador. Incluye medidores de señal y un botón de silencio de emergencia.
- 🎨 **Violeta Líquida y Modo Directo.** La interfaz está disponible en español e inglés y se adapta a pantallas horizontales y verticales. Guarda perfiles y prepara la voz, revisa las conexiones y prueba las alertas antes de transmitir.

---

## 📸 Capturas de pantalla

| Panel de control | Modo Directo | Mezclador de audio |
| :---: | :---: | :---: |
| [![Panel de control en una pantalla vertical](docs/media/streamvox-panel-chat.png)](docs/media/streamvox-panel-chat.png) | [![Preparación de perfiles y conexiones en Modo Directo](docs/media/streamvox-modo-directo.png)](docs/media/streamvox-modo-directo.png) | [![Mezclador de audio con canales para escritorio y OBS](docs/media/streamvox-mezclador.png)](docs/media/streamvox-mezclador.png) |
| *Chat, cola y reproductor visibles en pantalla vertical.* | *Perfiles, conexiones y pruebas de voz y alertas.* | *Volumen, silencio y medidores por salida.* |

---

## 🪟 Beta para Windows (10/11 x64)

La candidata local **0.2.0-beta.7** se prueba desde la carpeta de compilación y su instalador para revisión. Los enlaces de descarga pública corresponden a beta.6. [Guía de prueba](docs/WINDOWS.md#probar-la-candidata-020-beta7) · [Actualización de beta.6 a beta.7](docs/WINDOWS.md#actualizar-de-beta6-a-beta7)

1. Descarga el [instalador de StreamVox 0.2.0-beta.6](https://github.com/wasatnight/streamvox/releases/tag/v0.2.0-beta.6). La publicación incluye el SHA-256 para verificar el archivo.
2. Ejecuta el instalador y abre **StreamVox** desde Inicio.
3. Mantén la conexión a Internet durante la primera apertura para preparar los motores. [Guía de Windows](docs/WINDOWS.md).

### ⚡ Prueba rápida

1. Abre el estudio. Si usas Vite, puedes entrar desde el [estudio local](http://127.0.0.1:5173/#studio).
2. En **Biblioteca de voces**, escucha a **Dora** en español o a **Bella** en inglés. Si falta el modelo de Kokoro, comprueba que el servicio local está activo y pulsa **Instalar modelo**.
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

[Guía de plataformas y salidas](docs/PLATFORMS.md)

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
.\.venv\Scripts\python.exe -m pip install -r services/tts/requirements.txt
.\.venv\Scripts\python.exe services/tts/streamvox.py
```

Si `.venv` ya tiene las dependencias instaladas, basta con ejecutar la última línea. El servicio escucha en `127.0.0.1:4783`. Mantén las dos terminales abiertas y activa el audio desde los controles del estudio. Puedes instalar o quitar modelos en **Biblioteca de voces**. [Instalación de Piper y APIs de voz](docs/INSTALL.md).

---

## 📄 Licencia

La distribucion integrada de StreamVox by VoxTexto se ofrece bajo [GPL-3.0-only](LICENSE). El codigo original de nuestra autoria conserva tambien su licencia [Apache-2.0](LICENSE-APACHE). Los componentes, motores y modelos de terceros mantienen sus propias licencias y condiciones de uso. Consulta los [avisos de terceros](THIRD_PARTY_NOTICES.md) y la [disponibilidad del codigo fuente](SOURCE_AVAILABILITY.md).
