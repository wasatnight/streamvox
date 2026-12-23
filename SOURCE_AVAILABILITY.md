# StreamVox by VoxTexto - Source Availability

Version: 0.2.0-beta.8.1 (Windows prerelease)
The release provides the installer, editable StreamVox source, third-party corresponding source and SHA-256 checksums.
https://github.com/wasatnight/streamvox/releases/tag/v0.2.0-beta.8.1

## StreamVox

Repository:
https://github.com/wasatnight/streamvox

Integrated application license: GPL-3.0-only.

The project owner has authorized distribution under GPLv3.
Original project code also retains its Apache-2.0 license.

License texts:
- LICENSE
- LICENSE-GPL-3.0
- LICENSE-APACHE

Third-party components retain their respective licenses.
AVISOS-Y-FUENTES-beta.8.1.md documents source locations, notices and correspondence for the Windows installer.

## Piper TTS 1.9.0

License: GPL-3.0-or-later

https://github.com/OHF-Voice/piper1-gpl/tree/v1.9.0
https://pypi.org/project/piper-tts/1.9.0/

Source commit:
6383ff2c30fcae15d2a6a32aab6e9ebb5cd82d84

Embedded eSpeak NG revision:
724808c5a83f9ef95fdd0db886ba7ba537ff224a

Windows wheel SHA256:
58f34a4fb6e95f9a114edde28c3bce238e241e867ccebae0ac56f760f2e6d0f8

The release supplement includes the official Piper source distribution, the pinned eSpeak NG source and the Windows build workflow. The Piper CMake recipe contains the patches applied to eSpeak NG.

## Voice models

Individual model and dataset terms apply.

See:
docs/licenses/piper-voices.csv
docs/licenses/python-runtime.csv

## Distribution notes

The Windows installer downloads Python dependencies
from their original distributors during setup of
the runtime.

Piper voice models are downloaded separately on demand. The Windows runtime
excludes Kokoro-ONNX, Phonemizer-fork and espeakng-loader 0.2.4.
ElevenLabs synthesizes manual previews and authorized chat remotely under the user's account terms.

This document records source provenance.
It does not certify complete GPL compliance or
commercial-use authorization for every voice model.

## Microsoft Windows prerequisites

The installer includes the WebView2 SDK with its redistribution notices.
It does not bundle or download the Evergreen bootstrapper or Runtime.
If needed, end users obtain WebView2 directly from https://developer.microsoft.com/en-us/microsoft-edge/webview2/consumer.
See docs/WINDOWS.md for the SmartScreen privacy notice.

Microsoft Visual C++ Redistributable is not bundled.
When required, it is downloaded directly from Microsoft:

https://aka.ms/vc14/vc_redist.x64.exe

Its Authenticode signature is verified before execution.
Installation is subject to Microsoft's applicable terms.

The download and restart paths still require validation
on a clean Windows environment.
