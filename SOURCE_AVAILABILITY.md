# StreamVox by VoxTexto - Source Availability

Version: 0.2.0-beta.7
Status: Distribution compliance review in progress.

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
Corresponding source and third-party distribution
obligations remain under review before public release.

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

Complete corresponding source, patches and build
configuration remain to be assembled and verified.

## Phonemizer-fork 3.3.2

License: GPL-3.0-or-later

https://pypi.org/project/phonemizer-fork/3.3.2/#files

Wheel SHA256:
97305c76f4183b3825dae8f4c032265fe78c9946ce58c47d4b62161349264b74

Source distribution SHA256:
10e16e827d0443b087062e21b55e805c00989cf1343b2e81e734cae5f6c0cf69

Source-to-wheel correspondence remains to be verified.

## eSpeak NG Loader 0.2.4

Loader license: MIT
Copyright (c) 2025 thewh1teagle

https://github.com/thewh1teagle/espeakng-loader

Identified source revision:
0ddc87adf77e5850d7eeb542ac8a87d421b64daa

Referenced eSpeak NG revision:
4870adfa25b1a32b4361592f1be8a40337c58d6c

https://github.com/espeak-ng/espeak-ng/commit/4870adfa25b1a32b4361592f1be8a40337c58d6c

Windows wheel SHA256:
41f1e08ac9deda2efd1ea9de0b81dab9f5ae3c4b24284f76533d0a7b1dd7abd7

License and build documentation preserved under:
docs/licenses/espeakng-loader/

Exact correspondence with the published Windows
binary remains unconfirmed.

## Kokoro ONNX 0.5.0

License: MIT

https://pypi.org/project/kokoro-onnx/0.5.0/

## Voice models

Individual model and dataset terms apply.

See:
docs/licenses/kokoro-voices.csv
docs/licenses/piper-voices.csv
docs/licenses/python-runtime.csv

## Distribution notes

The Windows installer downloads Python dependencies
from their original distributors during setup of
the runtime.

Voice models are downloaded separately on demand.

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
