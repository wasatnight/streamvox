# Instalación local

Consulta los comandos del [README](../README.md). En PowerShell, usa dos terminales desde la raíz de StreamVox. En macOS o Linux, crea el entorno con `python3.12 -m venv .venv` y usa `.venv/bin/python` para los comandos de Python.

Vite escucha solo en 127.0.0.1:5173 y el servicio TTS en 127.0.0.1:4783. Mantén ambas terminales abiertas para conservar la experiencia completa. Los archivos de modelo opcionales ocupan aproximadamente 142,3 MB y la descarga contacta con GitHub Releases. Transcurrida la instalación, la síntesis Kokoro se ejecuta en CPU sin enviar texto ni audio fuera del equipo.

Si la biblioteca indica que el servicio de voz no está disponible, comprueba la segunda terminal y que el sitio se abrió con su URL local. La sección **Integraciones** muestra el estado de los motores. Web Speech necesita voces locales instaladas mediante las opciones de idioma y voz del sistema operativo. El listado y la reproducción dependen del navegador y del perfil del sistema.

Para usar Piper, instala su dependencia opcional en el mismo entorno y reinicia el servicio. En **Biblioteca de voces**, filtra por **Piper**, elige un paquete y pulsa **Instalar voz**. Puedes filtrar por idioma o buscar una variante como `es-MX`. Las descargas individuales contactan con Hugging Face.

```powershell
.\.venv\Scripts\python.exe -m pip install -r services/tts/requirements-piper.txt
```

## APIs de voz

En **Biblioteca de voces → APIs de voz**, puedes agregar voces de un servidor local compatible. Introduce la dirección `http://127.0.0.1:PUERTO/v1`, el ID de modelo, el ID de voz y la variante de idioma. El servidor debe devolver WAV PCM de 16 bits. Si requiere una clave, establece `STREAMVOX_LOCAL_TTS_KEY` antes de iniciar StreamVox.

Para habilitar Azure Speech en muestras manuales, usa un [recurso Speech con subdominio propio](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/how-to-speech-synthesis). En la terminal de PowerShell 7 que iniciará el servicio, asigna el nombre del recurso y la clave.

```powershell
$env:STREAMVOX_AZURE_SPEECH_RESOURCE = Read-Host 'Nombre del recurso Azure Speech'
$env:STREAMVOX_AZURE_SPEECH_KEY = Read-Host 'Clave del recurso Azure Speech' -MaskInput
.\.venv\Scripts\python.exe services/tts/streamvox.py
```

En **APIs de voz**, pulsa **Cargar voces de Azure**. La biblioteca consulta el catálogo del recurso y solo envía texto a Microsoft cuando pulsas **Escuchar en Azure**. El chat y Voice Studio usan voces locales. El ID de cliente de Twitch queda en **Integraciones**. Volver a iniciar el servicio requiere autorizar Twitch de nuevo.

## Tauri en desarrollo

Instala [los requisitos de Tauri 2](https://v2.tauri.app/start/prerequisites/) y arranca el servicio TTS. Si Vite ya está ejecutándose, detenlo para que Tauri pueda iniciar su propio proceso en el puerto 5173. Ejecuta `npm run desktop:dev`. El empaquetado está desactivado para esta fase.

## Pruebas

- `npm test` comprueba moderación y cola.
- `npm run build` verifica tipos y compila la aplicación.
- `npx playwright install chromium` prepara el navegador de pruebas. Ejecuta `npm run test:e2e`. En Windows con Edge puedes usar `$env:STREAMVOX_EDGE='1'` para probar con el navegador instalado.
- `.\.venv\Scripts\python.exe -m pytest -q tests/test_tts.py` verifica el servicio. Las pruebas reales de voz se ejecutan cuando el modelo opcional ya existe.
