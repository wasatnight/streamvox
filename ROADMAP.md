# Hoja de ruta

## Fase 1 · Estudio local

- [x] Navegar por landing y estudio en ES/EN y en pantallas estrechas.
- [x] Enviar mensajes del simulador y comprobar motivos de bloqueo, cola y caducidad.
- [x] Probar voz local del navegador en un equipo con voces ES/EN instaladas.
- [x] Instalar Kokoro por decisión explícita, verificar artefactos y sintetizar en español e inglés.
- [x] Verificar restauración de filtros y favoritos sin guardar mensajes.
- [x] Ejecutar las pruebas, registrar limitaciones y abrir la aplicación para revisión.

## Fase 2 · Twitch y OBS

- [x] Implementar OAuth con PKCE, el permiso de lectura y EventSub channel.chat.message.
- [x] Confirmar autorización y mensajes de un canal de Twitch con una cuenta y aplicación registradas.
- [x] Cubrir reconexión y deduplicación con pruebas locales del contrato de EventSub.
- [x] Verificar la fuente autenticada en OBS, la salida exclusiva y el nivel de voz por destino.

## Fase 3 · Kick

- [x] Implementar chat.message.sent con firma validada, deduplicación y retransmisión autenticada.
- [x] Comprobar multistream y aislamiento de sesiones con eventos de prueba.
- [ ] Desplegar el gateway HTTPS y validar la recepción de un canal real de Kick.

## Fase 4 · TikTok LIVE

- [x] Revisar el catálogo público de TikTok para desarrolladores y los conectores de terceros.
- [x] Integrar el flujo local de TikFinity detrás de una opción experimental y comprobar su contrato con eventos de prueba.
- [ ] Validar la compatibilidad y recepción durante un TikTok LIVE real.

## Fase 5 · Voice Lab

- [x] Incorporar Qwen3‑TTS 0.6B Base como motor local opcional para español e inglés.
- [x] Incorporar grabación guiada con consentimiento, control de nivel y selección de voz desde la biblioteca.
- [ ] Medir la latencia de las voces personales con OBS y un juego en ejecución.

## Fase 6 · Distribución

- [ ] Medir CPU, GPU, RAM, VRAM y latencia con OBS y juegos en ejecución.
- [ ] Auditar seguridad y accesibilidad, probar instaladores y revisar licencias.
- [ ] Obtener autorización antes de publicar en GitHub o desplegar.
