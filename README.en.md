# StreamVox by VoxTexto

**Version 0.2.0-beta.8 for Windows 10/11 x64** · [Download installer (.exe)](https://github.com/wasatnight/streamvox/releases/download/v0.2.0-beta.8/StreamVox-VoicePreview-0.2.0-beta.8-Windows-x64-Setup.exe) · [Source ZIP](https://github.com/wasatnight/streamvox/releases/download/v0.2.0-beta.8/StreamVox-VoicePreview-0.2.0-beta.8-Source.zip) · [Release and SHA-256](https://github.com/wasatnight/streamvox/releases/tag/v0.2.0-beta.8)

**FROM CHAT TO VOICE.** Your community has never sounded like this.

A local voice studio for streamers. Get chat from Twitch, Kick, TikTok LIVE, or the labeled simulator, apply moderation, and read queued messages aloud with Piper, Web Speech, or a compatible local voice API. Route supported voices to the desktop or the OBS Browser Source. ElevenLabs and Azure Speech offer manual previews. The Charcoal / Glass Portrait interface is available in Spanish and English.

[Spanish README](README.md) · [Architecture](ARCHITECTURE.md) · [Roadmap](ROADMAP.md) · [Step-by-step connection guide in Spanish](docs/CONNECT.md)

## StreamVox in action

A demonstration of the Charcoal / Glass Portrait interface recorded in an earlier beta.

![GIF showing the chat, voice queue, and audio meter in action](docs/media/streamvox-demo-chat.gif)

### Dashboard

![Dashboard on a portrait display with the chat, voice queue, and player in view](docs/media/streamvox-panel-chat.png)

### Live mode

![Profile setup, connections, voice checks, and alert tests in Live mode](docs/media/streamvox-modo-directo.png)

### Audio mixer

![Separate volume, mute controls, and meters for desktop audio and OBS](docs/media/streamvox-mezclador.png)

Download the [Windows 10/11 x64 beta installer](https://github.com/wasatnight/streamvox/releases/download/v0.2.0-beta.8/StreamVox-VoicePreview-0.2.0-beta.8-Windows-x64-Setup.exe) and open **StreamVox Beta de prueba** from Start. The first launch prepares the speech service. This beta uses a separate profile and local port 4793. [Windows guide](docs/WINDOWS.md)

## Run locally

Install Node.js 22.12 or newer, then open a terminal in the project directory.

```powershell
npm ci
npm run dev
```

Open the [local studio](http://127.0.0.1:5183/#studio). For the speech service on Windows, use Python 3.12 and run these commands in a second terminal in the same directory:

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r services/tts/requirements.txt -r services/tts/requirements-piper.txt
.\.venv\Scripts\python.exe services/tts/streamvox.py
```

Install and preview a Piper voice in **Voice library**, then send a simulated message and select **Play queue**. Send `!discord` to see a moderation decision. Change the display language from the top bar. See the [installation guide](docs/INSTALL.md) for Piper and the voice APIs.

[Set up Twitch, Kick, TikTok LIVE, and OBS](docs/PLATFORMS.md) in Integrations. Kick requires an HTTPS gateway and TikTok LIVE uses TikFinity Desktop in experimental mode. The Tauri development host requires Rust, MSVC, and WebView2.

Preferences stay on the device. Chat and audio stay in session memory. The integrated distribution of StreamVox by VoxTexto is licensed under [GPL-3.0-only](LICENSE). Our original project code also retains its [Apache-2.0 license](LICENSE-APACHE). Third-party components, engines and voice models retain their respective licenses and usage terms. See the [third-party notices](THIRD_PARTY_NOTICES.md) and [source availability](SOURCE_AVAILABILITY.md).
