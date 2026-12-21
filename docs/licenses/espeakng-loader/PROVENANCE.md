# eSpeak NG Loader 0.2.4 on Windows x64

The StreamVox installer ships a locked dependency list. The local setup downloads this wheel from PyPI when it provisions Python. The installer ships its Windows app, service source and lock, uv, and the WebView2 SDK loader. The eSpeak binary and dictionaries are in the downloaded wheel. Kokoro's models and voice bank are separate on-demand files. This check covers the loader, the eSpeak DLL and its data.

| Artifact | SHA-256 |
| --- | --- |
| [PyPI Windows x64 wheel](https://pypi.org/project/espeakng-loader/0.2.4/#espeakng_loader-0.2.4-py3-none-win_amd64.whl) | `41f1e08ac9deda2efd1ea9de0b81dab9f5ae3c4b24284f76533d0a7b1dd7abd7` |
| [`espeak-ng-libs-windows-x86_64.tar.gz`](https://github.com/thewh1teagle/espeakng-loader/releases/download/v0.1.0/espeak-ng-libs-windows-x86_64.tar.gz) | `94a66fd30ec94dbe573e3f65491e32b8aa5b890108f890d2b68b42343474f2b6` |
| [`espeak-ng-data.tar.gz`](https://github.com/thewh1teagle/espeakng-loader/releases/download/v0.1.0/espeak-ng-data.tar.gz) | `38896a06fde172b57828e6877a2dbf6d278590f7f6ef6007a155b4049891f650` |
| `espeak-ng.dll` in the wheel, release archive and installed runtime | `646d387acbc7ac2aa45e3625aa00a6835ae5d446ff8b0748298c3900b4dde258` |
| [Loader source archive](https://codeload.github.com/thewh1teagle/espeakng-loader/tar.gz/146599e29be31bf17d99f0bcb7dbb2f92aef3d95) | `d6496114cd0608988f5291f54d2d15b50cb37b7f007af00bb62cf93be1b3ceca` |
| [eSpeak NG source archive](https://codeload.github.com/espeak-ng/espeak-ng/tar.gz/4870adfa25b1a32b4361592f1be8a40337c58d6c) | `cd83f84c4e495f281ac14e919aecf2834306ec1ea1b498de8ef6000f3a0f90de` |

All 364 data files match across the wheel, the upstream data archive and the installed runtime. The loader's `__init__.py` matches the revision that declares version 0.2.4 after normalizing CRLF to LF. The upstream archives were updated on January 17, 2025, before the PyPI upload.

## Build from source

Extract the two source archives with the eSpeak source at `espeak-ng/` inside the loader checkout. The 0.2.4 source and the three preceding revisions checked pin eSpeak NG `4870adfa25b1a32b4361592f1be8a40337c58d6c`. They use the same Windows workflow. Changes between these recipes were diagnostic output and a Linux-only pthread flag. The reviewed recipe does not apply patches to eSpeak. [Loader version commit](https://github.com/thewh1teagle/espeakng-loader/commit/146599e29be31bf17d99f0bcb7dbb2f92aef3d95) · [eSpeak NG revision](https://github.com/espeak-ng/espeak-ng/commit/4870adfa25b1a32b4361592f1be8a40337c58d6c)

Run `build.sh` in Bash on a Windows x64 build environment with CMake and the Windows C/C++ toolchain. The script builds the shared DLL in Release, disables tests and runs with `COMPILE_INTONATIONS=OFF`. For the data, the separate CI job uses CMake with `DCOMPILE_INTONATIONS=ON`, then packages the installed `espeak-ng-data` directory. Follow the wheel workflow to place the data and DLL in `src/espeakng_loader/`, set `WHEEL_TAG=py3-none-win_amd64`, and run `uv build`. [Native build workflow](https://github.com/thewh1teagle/espeakng-loader/blob/146599e29be31bf17d99f0bcb7dbb2f92aef3d95/.github/workflows/build.yml) · [Wheel workflow](https://github.com/thewh1teagle/espeakng-loader/blob/146599e29be31bf17d99f0bcb7dbb2f92aef3d95/.github/workflows/pypi.yml)

## Distribution review

Keep the [MIT notice](LICENSE) for the loader and the GPL license from the eSpeak source archive. If distributing the wheel or its contents, supply the corresponding eSpeak source and build scripts with the applicable notices or use another mechanism permitted by its GPL terms. StreamVox's licensing notices are independent of the licenses for individual voice models and recordings.

The wheel workflow used a mutable `/releases/latest` URL. The matching assets establish the provenance of the shipped contents up to the upstream release archives. The publisher's original build log or an artifact attestation tying both archives to the exact native CI checkout and toolchain is still missing. A clean rebuild matching the released DLL and data would provide independent corroboration. Keep this candidate private pending review of that evidence. The older MIT notice comes from the upstream license commit, since the 0.2.4 source archive and published wheel omit the text. [MIT notice in upstream history](https://github.com/thewh1teagle/espeakng-loader/blob/0ddc87adf77e5850d7eeb542ac8a87d421b64daa/LICENSE)
