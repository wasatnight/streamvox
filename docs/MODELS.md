# Registro de modelos

## Kokoro · Referencia histórica hasta beta.7

StreamVox retiró Kokoro del runtime en beta.8. Este inventario documenta los artefactos de las betas anteriores.

| Motor | Artefacto | Tamaño | Identificación |
| --- | --- | ---: | --- |
| Kokoro 82M INT8 | kokoro-v1.0.int8.onnx | 114 119 327 B | sha256:ae315a79b623f244700e4afb9246c46a26066782e049ba174bf3ba433970ee9c |
| Kokoro 82M FP32 | kokoro-v1.0.onnx | 325 505 369 B | sha256:beb0d1848dee9a49da392cc3df26958d46cfa35d321edf434f52949153f0df3a |
| Kokoro 82M voces | voices-v1.0.bin | 28 214 398 B | sha256:bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d |

Los archivos se distribuían desde [kokoro-onnx model-files-v1.1](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.1), con la [licencia Apache-2.0 del modelo original](https://huggingface.co/hexgrad/Kokoro-82M). Consulta el [catálogo de voces de hexgrad](https://huggingface.co/hexgrad/Kokoro-82M/blob/main/VOICES.md) para idiomas, acentos documentados y procedencia. El uso comercial de los pesos se rige por la licencia aplicable. La beta.7 almacenaba estos modelos por separado en `.runtime/data`.

La beta.7 mostraba las 54 voces del banco Kokoro v1.0. Usaba FP32 cuando el archivo superaba la verificación y volvía a INT8 si FP32 no estaba instalado. Ambos se ejecutaban en CPU. Kokoro usaba eSpeak para la pronunciación. [Índice de voces, idiomas y licencia del banco](licenses/kokoro-voices.csv)

## Piper y Web Speech

La biblioteca indexa 190 paquetes con 63 variantes regionales. StreamVox descarga y verifica cada paquete cuando se pulsa **Instalar voz**. Algunos paquetes contienen varios locutores que se seleccionan en **Detalles de la voz**. El índice cita la ficha oficial fijada para cada paquete y distingue declaraciones de pesos y datos cuando la ficha lo permite. El motor Piper se instala desde su distribuidor con GPL-3.0-or-later. [Índice de fichas y licencias](licenses/piper-voices.csv) · [Catálogo fijado](https://huggingface.co/rhasspy/piper-voices/tree/9642c3d66c983be64ac78d7c95eaa30aee17f638) · [Motor Piper](https://github.com/OHF-Voice/piper1-gpl)

Web Speech muestra las voces de cualquier idioma que el navegador declara locales. Las licencias y condiciones comerciales dependen del proveedor del sistema.

## APIs de voz

La [guía de instalación](INSTALL.md#apis-de-voz) cubre la API local compatible con `/v1/audio/speech` y Azure Speech. Azure solo recibe una frase de ejemplo al pulsar **Escuchar en Azure**. Se aplican las cuotas, cargos y condiciones del recurso.

ElevenLabs consulta el catálogo de la cuenta y usa Flash v2.5 para muestras y chat autorizado. Los modelos se ejecutan en el servicio de ElevenLabs. [Presupuesto, compatibilidad y guía de prueba](ELEVENLABS-LIVE.md)

## Personajes y Voice Lab

| Personaje | Español | Inglés | Procedencia |
| --- | --- | --- | --- |
| Duende bromista (hasta beta.7) | `em_alex` | `am_puck` | Kokoro-82M, Apache-2.0 para los pesos del banco. |
| Presentadora animada (hasta beta.7) | `ef_dora` | `af_bella` | Kokoro-82M, Apache-2.0 para los pesos del banco. |
| Narrador de terror (hasta beta.7) | `em_santa` | `am_michael` | Kokoro-82M, Apache-2.0 para los pesos del banco. |
| Robot, susurro y monstruo | `es-419` | `en-us` | Variantes `klatt`, `whisper` y `Demonic` del ejecutable externo eSpeak NG y sus datos bajo GPL. |

Los seis presets históricos de Kokoro reutilizaban los pesos del banco. Voice Lab utiliza Qwen3-TTS 0.6B Base bajo Apache-2.0 y referencias que graba la persona. Las condiciones de uso de una voz personal dependen también del consentimiento. [Modelo Qwen3-TTS 0.6B Base](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-0.6B-Base) · [Auditoría de distribución](BETA7-REDISTRIBUTION.md)
