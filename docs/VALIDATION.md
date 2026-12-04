# Validación local · Fase 1

## Compilación y recorridos

Compilación de producción y verificación de tipos correctas. Cinco pruebas Vitest, cuatro Pytest y tres Playwright. Playwright en Edge para Windows recorrió el simulador, el motivo de moderación, la cola, la persistencia de idioma y reglas, y el audio Kokoro con pausa y salto. Se comprobó el rechazo del servicio para un origen ajeno y para solicitudes sin el encabezado de aplicación.

## Diseño, accesibilidad y responsive

Se revisaron portada, estudio y biblioteca renderizados a 1440 × 1000 y 390 × 844. La revisión cubrió contraste, composición, estados vacíos, navegación, controles y foco. El detector de Impeccable no reportó hallazgos en la revisión de fuentes. Axe no reportó infracciones de las reglas WCAG activadas en la portada y el panel en la prueba móvil. Playwright verificó que el contenido no desborda horizontalmente y que se respeta la preferencia de movimiento reducido. La revisión móvil se realizó con un viewport emulado.

## Síntesis y rendimiento

El servicio descargó y verificó los dos archivos del modelo Kokoro. Juntos suman 142 333 725 bytes. Produjo PCM mono de 24 kHz en español con Dora y en inglés con Bella. Dos solicitudes HTTP con el motor cargado tardaron 12,2 y 14,2 segundos para sonidos de cerca de tres segundos cada uno. Son mediciones de este entorno de desarrollo. Quedan por medir el rendimiento con OBS, los juegos, el consumo de memoria y las alternativas de aceleración.

Edge enumeró dos voces locales ES-MX en este equipo. La prueba directa observó el inicio y el fin de una locución de Microsoft Raul a través del control real de la biblioteca. La disponibilidad depende del sistema y del navegador.

## Escritorio

La CLI Tauri detectó la configuración y WebView2. Rust, Cargo y las herramientas MSVC no están instalados en este entorno, por lo que el host de escritorio queda pendiente de compilación y prueba. El instalador corresponde a la Fase 6.

## Fase 2 · Twitch y OBS

- El flujo interactivo en Edge preparó un enlace OAuth con PKCE, rechazó un estado inválido, recuperó la autorización pendiente al recargar y permitió cancelarla. Pytest comprobó el contrato de EventSub, la transferencia entre sockets y la deduplicación. Falta la prueba de autorización y recepción con un canal real.
- OBS Studio 33.0.3 portátil recibió una locución generada por Kokoro y registró señal en su mezclador. Se verificaron el recuadro y la retirada de la locución desde el servicio. Esta prueba se ejecutó en una escena local de la copia portátil.
- En Edge se comprobaron la salida exclusiva a la fuente de OBS, la devolución de señal real, el silencio de emergencia y los niveles guardados de forma independiente para Escritorio y OBS. Se comprobó que bajar el control al mínimo durante una locución real lleva la señal a cero en ambos destinos.
- El panel de integraciones se revisó a 390 y 1440 píxeles. Las comprobaciones automáticas de accesibilidad no registraron infracciones ni desbordamiento horizontal en esas vistas.
