# Cambios

## 0.2.0-beta.8.1 · ElevenLabs en directo

- Lectura de Twitch, Kick y TikTok LIVE con ElevenLabs en escritorio y OBS, con autorización por directo.
- Presupuesto verificado en el servicio, límite de longitud, separación entre saldo y consumo estimado y deduplicación de solicitudes de chat.
- Selector de motor, respaldo opcional con Piper y conservación de las muestras de ElevenLabs.

## 0.2.0-beta.8 · Versión preliminar para Windows

- Catálogo de ElevenLabs filtrado a voces compatibles con el plan gratuito, con muestras manuales para escritorio y OBS.
- Saldo de ElevenLabs y estimación por muestra antes de escuchar. El aviso de créditos distingue buscar de sintetizar.
- Síntesis local con Piper en un runtime sin Kokoro-ONNX ni su cadena de fonemización.
- Instalación y datos independientes de beta.7.
- Tutorial para conectar ElevenLabs, TikFinity, Twitch y Kick.

## 0.2.0 beta 7 · Candidata para Windows

- Diseño Charcoal / Glass Portrait con chat adaptable a monitores verticales y horizontales.
- Voces de personaje con efectos locales de Kokoro, detección opcional de eSpeak NG y presets para conectar motores externos. Las voces verificadas se pueden habilitar en la cola.
- El lanzador comprueba el arranque de Python y la navegación inicial de WebView2 por separado. **Abrir registro** selecciona `desktop-startup.log`. La salida de Python y de la preparación del entorno se conserva en `launcher.log`.
- Se mantiene el puerto 4783 y la verificación de identidad antes de recuperar un servicio de StreamVox. La instalación usa sus propios recursos web y runtime, al margen de las herramientas de desarrollo.

- Chat cronologico y limpieza de mensajes y alertas de prueba.
- Alertas de seguidores y regalos de TikTok LIVE con soporte transparente para OBS y formato vertical 9:16.
- Instalador ligero: reduccion aproximada del 55.2% en la candidata probada.
- Descarga independiente de Microsoft Visual C++ con verificacion de firma digital.
- Correccion del inicio automatico posterior a la instalacion.
- Distribucion integrada bajo GPL-3.0-only, conservando Apache-2.0 para el codigo original.
- Inventarios de licencias, avisos de terceros y documentacion de disponibilidad del codigo fuente.
- Revision de licencias de terceros y validacion limpia pendientes antes de la publicacion.

## 0.2.0 beta 6 · Windows

- Modo Directo reúne perfiles, precarga de la voz, estado de Twitch, Kick, TikTok LIVE y OBS, y pruebas de voz y alertas. Los perfiles nuevos guardan el nivel y silencio de Escritorio y OBS.
- Mezclador con ganancia y medidores dBFS independientes para Escritorio y OBS.
- Preparación anticipada de un mensaje de la cola automática con Kokoro, Piper o Voice Lab. Diagnóstico del intervalo entre locuciones.
- Voice Lab recuerda el procesador elegido y comprueba CUDA y VRAM antes de usar la GPU.
- Una segunda apertura reutiliza la ventana de escritorio. El lanzador comprueba quién usa el puerto 4783 y ofrece recuperar un servicio de StreamVox verificado.

## 0.2.0 beta 5 · Windows

- Voice Lab ofrece una descarga opcional de aceleración NVIDIA en equipos compatibles y permite preparar la voz seleccionada antes del directo.
- TikTok LIVE permite configurar alertas de seguidores y regalos con texto, sonido, video, duración y volumen. Incluye vista previa y envío de una alerta de prueba a la fuente de navegador de OBS.

## 0.2.0 beta 4 · Compilación local de Windows

- Permiso de micrófono para el origen local y la sesión de Voice Lab, con selector de dispositivo.
- Precarga y caché de voces propias, cancelación de generación y métricas por etapa, incluida la confirmación de inicio en OBS.
- CPU FP32 como modo inicial. CUDA FP32 opcional con comprobación de VRAM y retorno a CPU si falla.
- Voice Lab acelera la decodificación de mensajes cortos conservando la referencia completa. El modo rápido opcional usa CUDA Graphs en FP32 para generar el audio.

## 0.2.0 beta 2 · Windows

- Chat translúcido con un color estable por espectador e iconos de Twitch, Kick y TikTok LIVE en el chat, la cola y la fuente de OBS.
- Simulación de chat concurrido con 64 espectadores.
- La cola puede anunciar el nombre del usuario antes de su mensaje y alternar las voces compatibles en orden aleatorio.
- Integración de Kick mediante un gateway HTTPS propio e integración experimental de TikTok LIVE mediante TikFinity Desktop. [Pasos de conexión](docs/PLATFORMS.md).

## Fase 2

- Twitch mediante OAuth con PKCE y EventSub, integrado con la moderación y la cola del estudio.
- Fuente de navegador para OBS con URL privada, texto, onda y modo solo audio.
- Salida de voz exclusiva, nivel independiente por destino y medidor de señal Kokoro.

## 0.1.0 · Fase 1

- Landing Violeta Líquida y estudio bilingüe.
- Simulador de chat, moderación determinista y cola local.
- Biblioteca ES/EN con Kokoro ONNX INT8, descubrimiento de voces Web Speech locales y Voice Studio.
- Preferencias, perfiles, modo compacto y reproductor con señal PCM de Kokoro.
- Host de desarrollo Tauri y documentación de arquitectura, licencias y fases.
