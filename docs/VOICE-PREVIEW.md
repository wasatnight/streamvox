# StreamVox 0.2.0-beta.8 · Prueba de voces

El instalador **StreamVox-VoicePreview-0.2.0-beta.8-Windows-x64-Setup.exe** crea un acceso directo **StreamVox**. La instalación usa un identificador propio, guarda sus datos en **%LOCALAPPDATA%\StreamVox-VoicePreview** y escucha en **127.0.0.1:4793**. La beta.7 usa su perfil y su puerto habitual **4783**. Si pruebas Twitch u OBS en ambas, configura el callback o la fuente de esta beta por separado.

La [prueba local beta.8.1](ELEVENLABS-LIVE.md) añade lectura de chat con presupuesto.

## ElevenLabs en escritorio y OBS

1. Abre **Biblioteca de voces → ElevenLabs · Muestras manuales**.
2. Introduce una clave de tu cuenta con permiso para consultar voces y sintetizar. Para configurar la cuenta desde cero, abre el [tutorial de ElevenLabs](CONNECT.md#elevenlabs-y-créditos). Para consultar el saldo añade **User → Access** en esa misma clave. StreamVox conserva la clave únicamente en memoria del servicio local. Puedes desconectarla desde la misma sección.
3. Busca por idioma, estilo o término. Cada resultado indica **Plan gratuito · usa créditos** antes de **Escuchar**. El catálogo incluye las voces de tu cuenta compatibles con el plan gratuito, como voces predefinidas disponibles y las creadas con Voice Design. Las voces comunitarias requieren un plan de pago por API y se excluyen de esta edición.
4. Con **Escritorio**, el audio pasa por el mezclador de escritorio. Para **OBS**, copia la URL nueva desde **Integraciones → OBS** y pégala en una fuente de navegador. Cuando la fuente figure conectada, elige **OBS** en **Salida de la muestra** y pulsa **Escuchar**. La muestra pasa por el mezclador de OBS.
5. Solo se envía una frase fija al pulsar **Escuchar**. La fila muestra una estimación con la tarifa de Flash v2.5 de 0.5 créditos por carácter. El saldo del plan se actualiza después de la muestra. Consultar voces o el saldo no consume créditos de síntesis. ElevenLabs puede conservar el texto y el audio de la solicitud conforme a su política de retención.

[Autenticación](https://elevenlabs.io/docs/api-reference/authentication) · [Biblioteca de voces](https://elevenlabs.io/docs/eleven-creative/voices/voice-library/) · [Tarifa de créditos](https://elevenlabs.io/pricing) · [Retención](https://elevenlabs.io/docs/eleven-api/resources/zero-retention-mode)

## Piper sin conexión

Windows necesita preparar el runtime de Python la primera vez. Una vez preparado, Piper sintetiza sin red con las voces ya instaladas. Para reutilizar una voz, copia **su carpeta completa**, incluido el archivo oculto **.verified**, desde el directorio **data\piper** de la beta.7 a **%LOCALAPPDATA%\StreamVox-VoicePreview\data\piper**. Las carpetas copiadas quedan independientes. Después, filtra por **Piper** en la biblioteca y pulsa **Escuchar** o **Usar voz** para el chat.

## Distribución

Esta prueba reemplaza la ruta Kokoro por Piper y las muestras de ElevenLabs. El runtime de Windows excluye Kokoro-ONNX, Phonemizer-fork y el wheel espeakng-loader 0.2.4. Piper 1.9.0 tiene su propia biblioteca de eSpeak NG integrada y sigue sujeto a GPL-3.0-or-later. Los personajes que requieren un ejecutable externo de eSpeak NG siguen dependiendo de una instalación independiente. Consulta [Disponibilidad de fuentes](../SOURCE_AVAILABILITY.md) y [Avisos de terceros](../THIRD_PARTY_NOTICES.md). La publicación ofrece el ZIP fuente de StreamVox, el suplemento de Piper y los avisos de la distribución integrada.

## Compilar localmente

Ejecuta **npm ci** desde esta carpeta. El script **apps\desktop\windows\build.ps1** compila la aplicación y genera el instalador de la beta. Usa **-Offline** con una caché de herramientas ya preparada y rutas separadas para **-WorkDir** y **-OutputDir**. Para desarrollo web, **npm run dev** abre el puerto **5183** y **services\tts\streamvox.py** escucha en **4793**.


## Verificación local del instalador

- Consulta **SHA256SUMS-beta.8.txt**, junto al instalador, para verificar la revisión exacta.
- El entorno limpio se preparó sin red con las 34 dependencias fijadas y pasó `uv pip check`. Piper estaba presente. Kokoro-ONNX, espeakng-loader y Phonemizer no estaban instalados.
- El servicio empaquetado sirvió el estudio y generó WAV reales con `es_MX-ald-medium` y `es_MX-claude-high`. Las pruebas de Piper bloquearon conexiones de red durante la síntesis y reutilizaron modelos existentes.
- Se verificaron el envío de muestras manuales a escritorio y OBS con respuestas de ElevenLabs simuladas, y la reproducción y señal de Piper en la fuente de navegador de OBS en Edge.
- Las pruebas automatizadas usan respuestas de ElevenLabs simuladas. El instalador carece de firma Authenticode.
- El instalador y el ZIP fuente congelados de la beta.7 conservaron sus SHA-256 originales. La beta.8 se distribuye como versión preliminar.
