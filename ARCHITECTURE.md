# Arquitectura de StreamVox by VoxTexto

## Base de la Fase 1

El estudio y la landing son una sola aplicación React, Vite y TypeScript. La URL /#studio abre el estudio. Zustand guarda preferencias pequeñas con versión en localStorage. El historial, los mensajes, el audio y la cola permanecen en memoria. SQLite pertenece al servicio local y registra las instalaciones de modelo después de verificar los archivos. El navegador y Tauri comparten el mismo frontend.

| Ruta | Responsabilidad |
| --- | --- |
| apps/web | Raíz Vite, navegación, estado de sesión y visualización |
| apps/desktop | Host Tauri 2 con el mismo frontend |
| packages/ui | Identidad, animación y controles compartidos |
| packages/types | ChatMessage, Voice y TTSEngine |
| packages/core | Normalización, moderación, cola y adaptadores TTS |
| packages/connectors | Contrato de conectores y simulador |
| services/tts | FastAPI, Kokoro ONNX CPU, gestión de modelos y SQLite |
| services/gateway | Webhooks oficiales de Kick y retransmisión autenticada al estudio |
| tests | Pruebas del núcleo y recorridos de navegador |

## Flujo de voz

El simulador produce ChatMessage. El filtro determinista devuelve texto normalizado o un motivo de bloqueo. El reproductor consume una sola sesión de voz a la vez. TTSEngine devuelve controles de reproducción, pausa y finalización uniformes. El motor Kokoro devuelve WAV por una API de bucle local. Web Audio alimenta el visualizador únicamente cuando hay PCM accesible. Web Speech emplea voces ES/EN con localService comprobado y entrega eventos de reproducción sin acceso a PCM. El selector de dispositivo aparece cuando el navegador ofrece esa API.

## Límites del servicio

Bucle local en 127.0.0.1:4783, orígenes exactos, encabezado de aplicación para operaciones y cuerpo acotado. La UI conoce la URL fija, sin credenciales de terceros. El servicio usa una única inferencia concurrente. Cancelar en el cliente impide reproducir una respuesta obsoleta; una llamada ONNX que ya empezó libera su turno al terminar. El binario ONNX cuantizado y su banco de voces son opcionales. Se descargan con solicitud explícita, tamaño máximo, SHA-256 fijado, progreso y publicación de archivos tras verificación. El contenido de chat no llega a los servidores de modelos. La instalación se puede eliminar.

## Decisiones de compatibilidad

- CPU en esta fase. La GPU, medición de recursos bajo OBS y ajuste fino quedan en Fase 6.
- HTTP para WAV, estado y progreso. Las fuentes remotas y el canal de eventos WebSocket se incorporan cuando exista un productor de eventos real.
- Tauri 2 requiere Rust, MSVC y WebView2 en Windows. El servicio Python arranca por separado durante desarrollo. El empaquetado se evalúa en Fase 6.
- Se adopta Apache-2.0 para el código propio. Piper GPL-3.0 y licencias por voz requieren revisión antes de distribuir. Consulta el [registro de modelos](docs/MODELS.md).

## Fase 2

Consulta [Twitch, OBS y nivel de salida](docs/ARCHITECTURE-LIVE.md) para la arquitectura de integración y [la guía de plataformas](docs/PLATFORMS.md) para configurarlas.
