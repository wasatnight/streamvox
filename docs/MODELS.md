# Registro de modelos

| Motor | Artefacto | Tamaño | Identificación |
| --- | --- | ---: | --- |
| Kokoro 82M INT8 | kokoro-v1.0.int8.onnx | 114 119 327 B | sha256:ae315a79b623f244700e4afb9246c46a26066782e049ba174bf3ba433970ee9c |
| Kokoro 82M FP32 | kokoro-v1.0.onnx | 325 505 369 B | sha256:beb0d1848dee9a49da392cc3df26958d46cfa35d321edf434f52949153f0df3a |
| Kokoro 82M voces | voices-v1.0.bin | 28 214 398 B | sha256:bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d |

Los archivos se descargan desde [kokoro-onnx model-files-v1.1](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.1), con la [licencia Apache-2.0 del modelo original](https://huggingface.co/hexgrad/Kokoro-82M). Consulta el [catálogo de voces de hexgrad](https://huggingface.co/hexgrad/Kokoro-82M/blob/main/VOICES.md) para idiomas, acentos documentados y procedencia. El uso comercial de los pesos se rige por la licencia aplicable. Los modelos se almacenan por separado en .runtime/data y pueden quitarse desde la aplicación.

StreamVox muestra las 54 voces del banco Kokoro v1.0. Usa FP32 cuando el archivo supera la verificación y vuelve a INT8 si FP32 no está instalado. Ambos se ejecutan en CPU. Kokoro usa eSpeak para la pronunciación, que puede variar según el idioma.

## Piper y Web Speech

La biblioteca indexa los 190 paquetes del [catálogo oficial de Piper](https://huggingface.co/rhasspy/piper-voices/tree/9642c3d66c983be64ac78d7c95eaa30aee17f638), con 63 variantes regionales. StreamVox descarga y verifica cada paquete cuando se pulsa **Instalar voz**. Algunos paquetes contienen varios locutores que se seleccionan en **Detalles de la voz**. El enlace de cada paquete lleva a su ficha de licencia. [El motor Piper](https://github.com/OHF-Voice/piper1-gpl) se instala por separado y se distribuye bajo GPL-3.0.

Web Speech muestra las voces de cualquier idioma que el navegador declara locales. Las licencias y condiciones comerciales dependen del proveedor del sistema.

## APIs de voz

La [guía de instalación](INSTALL.md#apis-de-voz) cubre la API local compatible con `/v1/audio/speech` y Azure Speech. Azure solo recibe una frase de ejemplo al pulsar **Escuchar en Azure**. Se aplican las cuotas, cargos y condiciones del recurso.
