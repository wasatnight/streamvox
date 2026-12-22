# Arquitectura de StreamVox by VoxTexto

## Arquitectura actual

El estudio y la portada comparten una aplicación React, Vite y TypeScript. Zustand guarda preferencias versionadas en localStorage. El historial, el audio, la cola y la autorización de ElevenLabs permanecen en memoria. El navegador de desarrollo, Tauri y el lanzador de Windows con WebView2 usan el mismo frontend.

| Ruta | Responsabilidad |
| --- | --- |
| apps/web | Raíz Vite, navegación, estado de sesión y visualización |
| apps/desktop | Lanzador Windows con WebView2 y host Tauri para desarrollo |
| packages/ui | Identidad, animación y controles compartidos |
| packages/types | ChatMessage, Voice y TTSEngine |
| packages/core | Normalización, moderación, cola y adaptadores TTS |
| packages/connectors | Contrato de conectores y simulador |
| services/tts | FastAPI, Piper local, APIs de voz, Voice Lab y control de presupuesto para ElevenLabs |
| services/gateway | Webhooks oficiales de Kick y retransmisión autenticada al estudio |
| tests | Pruebas del núcleo y recorridos de navegador |

## Flujo de voz

Los conectores y el simulador producen eventos ChatMessage. El filtro determinista devuelve texto normalizado o un motivo de bloqueo. El reproductor consume una locución a la vez. Piper y el adaptador oficial de ElevenLabs entregan WAV al escritorio o a la fuente de navegador de OBS. Web Audio alimenta el medidor con PCM y aplica el mezclador. Web Speech emplea voces locales disponibles para escritorio y entrega eventos sin acceso a PCM.

## Límites del servicio

Bucle local en 127.0.0.1:4793, orígenes exactos, encabezado de aplicación y cuerpo acotado. Piper sintetiza localmente con pesos verificados. ElevenLabs recibe el texto de una muestra o de una locución autorizada, usa la clave de esa sesión y reserva presupuesto antes de emitir el POST. El servicio cancela la entrega de audio obsoleto y evita repetir envíos con cargo incierto. [Flujo y límites de ElevenLabs](docs/ELEVENLABS-LIVE.md)

## Decisiones históricas de la Fase 1

- CPU en esta fase. La GPU, medición de recursos bajo OBS y ajuste fino quedan en Fase 6.
- HTTP para WAV, estado y progreso. Las fuentes remotas y el canal de eventos WebSocket se incorporan cuando exista un productor de eventos real.
- Tauri 2 requiere Rust, MSVC y WebView2 en Windows. El servicio Python arranca por separado durante desarrollo. El empaquetado se evalúa en Fase 6.
- Se adopta Apache-2.0 para el código propio. Piper GPL-3.0 y licencias por voz requieren revisión antes de distribuir. Consulta el [registro de modelos](docs/MODELS.md).

## Fase 2

Consulta [Twitch, OBS y nivel de salida](docs/ARCHITECTURE-LIVE.md) para la arquitectura de integración y [la guía de plataformas](docs/PLATFORMS.md) para configurarlas.
