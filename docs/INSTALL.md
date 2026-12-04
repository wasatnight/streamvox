# Instalación local

Consulta los comandos del [README](../README.md). En PowerShell, usa dos terminales desde la raíz de StreamVox. En macOS o Linux, crea el entorno con `python3.12 -m venv .venv` y usa `.venv/bin/python` para los comandos de Python.

Vite escucha solo en 127.0.0.1:5173 y el servicio TTS en 127.0.0.1:4783. Mantén ambas terminales abiertas para conservar la experiencia completa. Los archivos de modelo opcionales ocupan aproximadamente 142,3 MB y la descarga contacta con GitHub Releases. Transcurrida la instalación, la síntesis Kokoro se ejecuta en CPU sin enviar texto ni audio fuera del equipo.

Si la biblioteca indica que el servicio de voz no está disponible, comprueba la segunda terminal y que el sitio se abrió con su URL local. La sección **Integraciones** muestra el estado real de ambos motores. Web Speech necesita voces locales ES/EN instaladas mediante las opciones de idioma y voz del sistema operativo. El listado y la reproducción dependen del motor del navegador y del perfil del sistema.

## Tauri en desarrollo

Instala [los requisitos de Tauri 2](https://v2.tauri.app/start/prerequisites/) y arranca el servicio TTS. Si Vite ya está ejecutándose, detenlo para que Tauri pueda iniciar su propio proceso en el puerto 5173. Ejecuta `npm run desktop:dev`. El empaquetado está desactivado para esta fase.

## Pruebas

- `npm test` comprueba moderación y cola.
- `npm run build` verifica tipos y compila la aplicación.
- `npx playwright install chromium` prepara el navegador de pruebas. Ejecuta `npm run test:e2e`. En Windows con Edge puedes usar `$env:STREAMVOX_EDGE='1'` para probar con el navegador instalado.
- `.\.venv\Scripts\python.exe -m pytest -q tests/test_tts.py` verifica el servicio. Las pruebas reales de voz se ejecutan cuando el modelo opcional ya existe.
