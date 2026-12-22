# StreamVox by VoxTexto

**Version 0.2.0-beta.8 for Windows 10/11 x64** · [Download installer (.exe)](https://github.com/wasatnight/streamvox/releases/download/v0.2.0-beta.8/StreamVox-VoicePreview-0.2.0-beta.8-Windows-x64-Setup.exe) · [Source ZIP](https://github.com/wasatnight/streamvox/releases/download/v0.2.0-beta.8/StreamVox-VoicePreview-0.2.0-beta.8-Source.zip) · [Release and SHA-256](https://github.com/wasatnight/streamvox/releases/tag/v0.2.0-beta.8)

**FROM CHAT TO VOICE.** Your community has never sounded like this.

A local voice studio for streamers. Get chat from Twitch, Kick, TikTok LIVE, or the labeled simulator, apply moderation, and read queued messages aloud with Piper, Web Speech, a compatible local voice API, or ElevenLabs with explicit consent and a stream budget. Route supported voices to the desktop or the OBS Browser Source. Azure Speech offers manual previews. The Charcoal / Glass Portrait interface is available in Spanish and English.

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

The public beta.8 installer offers manual ElevenLabs previews. Open **StreamVox** from Start after installing. The first launch prepares the speech service on port 4793. This branch contains beta.8.1 for local live chat testing. [Windows guide](docs/WINDOWS.md)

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

For live ElevenLabs, connect a key with **Voices → Read**, **Text to Speech → Access**, and **User → Access**. Choose **Use voice**, set a credit and length limit, and authorize the use of credits. Turn on **Autoplay** in the Dashboard, then send a message through a connected platform. ElevenLabs receives spoken chat text and uses account credits. Free-plan access does not grant commercial rights. [ElevenLabs Live guide](docs/ELEVENLABS-LIVE.md)

Preferences stay on the device. The local chat history and credentials stay in session memory. ElevenLabs receives text only for manual previews or authorized live speech. The integrated distribution of StreamVox by VoxTexto is licensed under [GPL-3.0-only](LICENSE). Our original project code also retains its [Apache-2.0 license](LICENSE-APACHE). Third-party components, engines and voice models retain their respective licenses and usage terms. See the [third-party notices](THIRD_PARTY_NOTICES.md) and [source availability](SOURCE_AVAILABILITY.md).
