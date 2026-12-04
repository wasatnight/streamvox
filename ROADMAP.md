# Hoja de ruta

## Fase 1 · Estudio local

- [x] Navegar por landing y estudio en ES/EN y en pantallas estrechas.
- [x] Enviar mensajes del simulador y comprobar motivos de bloqueo, cola y caducidad.
- [x] Probar voz local del navegador en un equipo con voces ES/EN instaladas.
- [x] Instalar Kokoro por decisión explícita, verificar artefactos y sintetizar en español e inglés.
- [x] Verificar restauración de filtros y favoritos sin guardar mensajes.
- [x] Ejecutar las pruebas, registrar limitaciones y abrir la aplicación para revisión.

## Fase 2 · Twitch y OBS

- [ ] Validar OAuth, permisos mínimos, renovación y EventSub channel.chat.message.
- [ ] Verificar reconexión, deduplicación y revocación.
- [ ] Validar Browser Source autenticada y evitar reproducción duplicada.

## Fase 3 · Kick

- [ ] Validar webhook oficial chat.message.sent y retransmisión autenticada.
- [ ] Probar multistream y aislamiento de sesiones.

## Fase 4 · TikTok LIVE

- [ ] Validar opciones oficiales y condiciones de uso.
- [ ] Mantener cualquier adaptador experimental detrás de una bandera.

## Fase 5 · Voice Lab

- [ ] Evaluar Piper, Chatterbox y Qwen3-TTS por licencia, hardware y calidad.
- [ ] Documentar consentimiento y validar el flujo para voces propias u originales.

## Fase 6 · Distribución

- [ ] Medir CPU, GPU, RAM, VRAM y latencia con OBS y juegos en ejecución.
- [ ] Auditar seguridad y accesibilidad, probar instaladores y revisar licencias.
- [ ] Obtener autorización antes de publicar en GitHub o desplegar.
