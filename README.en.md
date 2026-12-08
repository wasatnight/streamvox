# StreamVox by VoxTexto

**Version 0.2.0-beta.6 for Windows 10/11 x64** · [Download installer (.exe)](https://github.com/wasatnight/streamvox/releases/download/v0.2.0-beta.6/StreamVox-0.2.0-beta.6-Windows-x64-Setup.exe) · [Download as ZIP](https://github.com/wasatnight/streamvox/releases/download/v0.2.0-beta.6/StreamVox-0.2.0-beta.6-Windows-x64-Setup.zip) · [Release and SHA-256](https://github.com/wasatnight/streamvox/releases/tag/v0.2.0-beta.6)

**FROM CHAT TO VOICE.** Your community has never sounded like this.

A local voice studio for streamers. Get chat from Twitch, Kick, TikTok LIVE, or the labeled simulator, apply moderation, and read queued messages aloud with Kokoro, Piper, Web Speech, or a compatible local voice API. Route supported voices to the desktop or the OBS Browser Source. Azure Speech is available for manual previews. The Liquid Violet interface is available in Spanish and English.

[Spanish README](README.md) · [Architecture](ARCHITECTURE.md) · [Roadmap](ROADMAP.md) · [Installation](docs/INSTALL.md)

## StreamVox in action

A preview of the redesign on `main`. The 13-second GIF shows simulated Twitch, Kick, and TikTok LIVE chat on a portrait display. Kokoro reads the queue aloud, and the meter shows the audio signal.

![GIF showing the chat, voice queue, and audio meter in action](docs/media/streamvox-demo-chat.gif)

### Dashboard

![Dashboard on a portrait display with the chat, voice queue, and player in view](docs/media/streamvox-panel-chat.png)

### Live mode

![Profile setup, connections, voice checks, and alert tests in Live mode](docs/media/streamvox-modo-directo.png)

### Audio mixer

![Separate volume, mute controls, and meters for desktop audio and OBS](docs/media/streamvox-mezclador.png)

Download the [Windows 10/11 x64 beta installer](https://github.com/wasatnight/streamvox/releases/tag/v0.2.0-beta.6) from GitHub Releases. The first launch downloads the speech engine dependencies. See the [Windows test guide](docs/WINDOWS.md).

## Run locally

Install Node.js 22.12 or newer, then open a terminal in the project directory.

```powershell
npm ci
npm run dev
```

Open the [local studio](http://127.0.0.1:5173/#studio). For Kokoro on Windows, use Python 3.12 and run these commands in a second terminal in the same directory:

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r services/tts/requirements.txt
.\.venv\Scripts\python.exe services/tts/streamvox.py
```

Install the optional Kokoro model in **Voice library**. Preview Dora in Spanish or Bella in English, then send a simulated message and select **Play queue**. Send `!discord` to see a moderation decision. Change the display language from the top bar. See the [installation guide](docs/INSTALL.md) for Piper and the voice APIs.

[Set up Twitch, Kick, TikTok LIVE, and OBS](docs/PLATFORMS.md) in Integrations. Kick requires an HTTPS gateway and TikTok LIVE uses TikFinity Desktop in experimental mode. The Tauri development host requires Rust, MSVC, and WebView2.

Preferences stay on the device. Chat and audio stay in session memory. Code is licensed under [Apache-2.0](LICENSE). See the [third-party notices](THIRD_PARTY_NOTICES.md).
