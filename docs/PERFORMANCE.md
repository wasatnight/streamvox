# Auditoría técnica de StreamVox

[Mediciones de beta.7 para beta.8](BETA7-BASELINE.md).

Se revisó `main` en el commit `5f4e66c` y se preparó una compilación local de Windows de la beta.4. El trabajo usa los runtimes y modelos existentes. Los perfiles de voz de las pruebas de rendimiento se crean en una carpeta temporal y el script imprime únicamente duraciones y métricas.

Los conectores y el simulador entregan mensajes al estudio, donde se moderan y entran en una cola con límite y caducidad. El reproductor selecciona la voz y solicita la síntesis al motor. Para los motores locales, el servicio lee el modelo y entrega WAV por loopback. En escritorio se decodifica en Web Audio. En OBS lo recibe la fuente de navegador, que confirma el estado.

## Prioridades

| Prioridad | Hallazgo | Cambio o verificación |
| --- | --- | --- |
| P0 | Voice Lab ya seleccionaba el dispositivo en el navegador. El host de Windows dejaba el permiso de WebView2 a su comportamiento predeterminado. | El host pide consentimiento por sesión solo para el micrófono, tras un clic en Voice Lab dentro del origen local que sirve el proceso de escritorio. La página declara una política de permisos propia. La lista conserva el dispositivo al reconectarlo y muestra un error si deja de estar disponible. |
| P0 | La interfaz mostraba un tiempo agregado. En OBS ese valor terminaba antes de que la fuente confirmara el inicio. | El panel separa moderación, espera, servicio, carga, preparación de voz, generación, decodificación e inicio confirmado por OBS cuando se dispone de cada dato. |
| P0 | Las voces propias tardaban en volver a sintetizar frases idénticas y un salto podía dejar la generación anterior ocupando el worker. | Se reutilizan hasta tres referencias ICL en el worker. Pueden reutilizarse en RAM hasta 24 WAV de hasta 512 KiB durante cinco minutos. Un cambio de perfil invalida sus entradas y eliminarlo purga su audio. Si el cliente cancela, el servicio detiene el worker de Voice Lab y lo reconstruye en la siguiente solicitud. |
| P1 | En las pruebas previas, la RTX 2060 ejecutó FP32. FP16 falló y X-Vector perdió calidad. | CPU FP32 con referencia y transcripción completas queda como modo inicial. CUDA FP32 es experimental y solo aparece utilizable con el runtime opcional. Se comprueba CUDA y la VRAM libre antes de seleccionarlo. Ante un fallo, se vuelve a CPU y se ofrece repetir el mensaje. |
| P1 | En Twitch, Kick y TikTok LIVE, la moderación y la cola ya comparten el mismo flujo. | Los cambios en la medición y salida conservan las reglas y las asignaciones. Las pruebas del simulador y conectores cubren el procesamiento. Queda la prueba de canales reales con juego y OBS. |

El permiso de WebView2 se solicita por sesión y la autorización de Windows sigue aplicando. La confirmación de OBS mide cuándo la fuente de navegador reporta reproducción, con la resolución de su ciclo de consulta. La medición de escritorio cubre hasta que se programa el audio en Web Audio, y el script Python mide hasta obtener el WAV completo. [Permisos de WebView2](https://learn.microsoft.com/en-us/dotnet/api/microsoft.web.webview2.core.corewebview2permissionrequestedeventargs).

## Reproducir la medición

Desde la raíz, utiliza un Python que ya tenga las dependencias del servicio, la carpeta de Voice Lab existente y un JSON de referencia **sintético** con `name`, `language`, `consent` y las tres tomas PCM de 24 kHz en `clips`. El script usa la misma frase en cada modo y conserva la duración del audio para calcular RTF como tiempo de síntesis dividido entre duración reproducible.

```powershell
python tests/benchmark_voice_lab.py --lab-root <carpeta-voice-lab> --reference <referencia-sintetica.json> --device cpu
python tests/benchmark_voice_lab.py --lab-root <carpeta-voice-lab> --reference <referencia-sintetica.json> --cuda-python <python-cuda-existente> --device both
```

La primera prueba incluye la carga del worker, el modelo y la referencia. La segunda vuelve a generar la misma frase con la referencia ya cargada. La tercera verifica la reutilización del audio. En el panel de la aplicación, **Integraciones → Estado local** muestra la medición de la última reproducción. **Voice Lab → Cargar modelo** permite adelantar la carga antes de que llegue el primer mensaje.

Las pruebas previas en la RTX 2060 de 6 GB dieron 22.24 s en CPU FP32 ICL y 23.60 s en GPU FP32 ICL, con 4.70 GB de pico de VRAM asignada en GPU. Las salidas duraron distinto. El resultado anterior en X-Vector fue más rápido y de peor calidad. [Fallo FP16 documentado en RTX 2060](https://github.com/QwenLM/Qwen3-TTS/issues/43).

### Medición de esta fase en CPU y CUDA

Se usó una voz de referencia sintética en español y el mismo mensaje. No se midieron juego, OBS ni transporte HTTP en este ensayo.

| Estado | Hasta obtener WAV | Duración de audio | RTF |
| --- | ---: | ---: | ---: |
| CPU, worker y modelo en frío | 168.80 s | 1.84 s | 91.74 |
| CPU, modelo y referencia cargados | 18.66 s | 1.68 s | 11.11 |
| CPU, reutilización del mismo WAV en RAM | 0.6 ms | 1.68 s | <0.001 |
| RTX 2060 FP32, worker y modelo en frío | 27.08 s | 1.84 s | 14.72 |
| RTX 2060 FP32, modelo y referencia cargados | 16.37 s | 1.76 s | 9.30 |
| RTX 2060 FP32, reutilización del mismo WAV en RAM | 0.5 ms | 1.76 s | <0.001 |

En la corrida fría de CPU se midieron 46.31 s de carga del modelo, 8.48 s de preparación de la referencia y 29.17 s de generación. El resto incluyó el inicio de Python, importaciones y comunicación con el worker. El estado de la caché del sistema operativo y la carga de la máquina pueden afectar las mediciones en frío. La precarga adelanta el costo de abrir el modelo. El ahorro de 18.66 s a 0.6 ms corresponde al mismo audio reutilizado.

## Motores y reproducción progresiva

| Motor | Ruta actual |
| --- | --- |
| ElevenLabs | Flash v2.5 en la nube para chat autorizado y muestras manuales. |
| Piper | Local con modelos opcionales por idioma, salida de escritorio y fuente de OBS. |
| Voces del navegador | Síntesis del sistema en escritorio. El navegador controla el audio. |
| Azure | Muestras manuales opcionales. |
| API local | Motor compatible en loopback que entrega WAV. |
| Voice Lab | Qwen3-TTS 0.6B Base opcional. CPU FP32 como valor inicial y CUDA FP32 experimental para un entorno existente. |

El Qwen 0.1.1 integrado devuelve la onda completa. FastAPI, el reproductor y la fuente de OBS trabajan con ese WAV. Una respuesta HTTP por fragmentos sobre ese WAV solo cambiaría la transferencia una vez terminada la inferencia.

El proyecto `faster-qwen3-tts` tiene licencia MIT y ofrece una ruta que sí emite audio durante la generación. Su ruta Torch usa CUDA Graphs, con un predictor de códigos y un generador acelerados; sus cifras de Windows sirven como referencia para otra GPU y otro entorno. La comparación en la RTX 2060 debe comprobar precisión, calidad ICL, TTFA, degradación de audio y VRAM con OBS y el juego antes de integrarlo. Las pruebas con FP16 y X-Vector siguen fuera de los valores iniciales por los resultados anteriores. [Código, licencia y benchmarks de faster-qwen3-tts](https://github.com/andimarafioti/faster-qwen3-tts).

### Aceleración probada en este equipo

El decodificador conserva la referencia completa hasta terminar la atención. En secuencias que caben en un tramo del decodificador, la última etapa de convoluciones procesa únicamente la voz generada y los 25 cuadros de contexto anteriores. Los trabajos largos siguen las divisiones originales del decodificador. Las dos siguientes comparaciones en CPU usaron la misma semilla, el mismo modelo y una referencia sintética en español. Las muestras PCM de cada par coincidieron.

| Mensaje nuevo | Qwen en CPU antes | Qwen en CPU con el cambio |
| --- | ---: | ---: |
| 1.76 s de audio | 19.96 s | 15.02 s |
| 2.80 s de audio | 27.10 s | 22.22 s |

**NVIDIA CUDA · rápido (experimental)** utiliza `faster-qwen3-tts==0.2.5` para generar los códigos de audio en la RTX 2060. Mantiene FP32 y la referencia ICL. El decodificador sigue en CPU. En el benchmark del worker, la solicitud fría tardó **24.89 s** y una generación con modelo y referencia cargados tardó **3.70 s** para **2.08 s** de audio. La reutilización del WAV tardó **0.5 ms**. La reproducción sigue usando un WAV completo en escritorio y OBS. Falta medir latencia y calidad percibida durante una transmisión con el juego abierto.

El ensayo incremental con el decodificador original en CPU entregó el primer audio en **6.45 s** con el modelo cargado y produjo pausas entre bloques. El modo rápido usa la entrega de WAV completo verificada arriba. Para desarrollar reproducción progresiva hacen falta una medición continua del búfer, confirmación de inicio en escritorio y OBS, y cancelación de fragmentos.

Para habilitar el modo rápido en otro entorno de pruebas compatible, usa el Python CUDA existente con PyTorch 2.8 y Qwen-TTS 0.1.1. Coloca el paquete MIT `faster-qwen3-tts==0.2.5` sin sus dependencias en una carpeta separada, por ejemplo con `uv pip install --no-deps --target <carpeta> faster-qwen3-tts==0.2.5`. Configura `STREAMVOX_VOICE_LAB_CUDA_PYTHON` con ese ejecutable y `STREAMVOX_VOICE_LAB_CUDA_GRAPHS_PATH` con la carpeta del paquete. El modo requiere 4400 MiB libres al activarse y puede volver a CPU si la memoria cambia. Selecciona **Cargar modelo** en Voice Lab para anticipar la carga y la captura de los grafos. El benchmark admite `--device cuda-graphs` con esas variables. [Versión 0.2.5 en PyPI](https://pypi.org/project/faster-qwen3-tts/0.2.5/).

Desde la beta.5, el instalador de Windows ofrece **Voice Lab → Descargar aceleración NVIDIA** al detectar una tarjeta compatible. El paquete descarga el entorno CUDA aislado en los datos de StreamVox y comparte el modelo de Voice Lab. Después de instalarlo, elige **NVIDIA CUDA · rápido (experimental)**. Con una voz propia seleccionada para el chat, pulsa **Preparar** junto al nombre de la voz para dejar cargada su referencia y adelantar la primera inferencia de CUDA. En equipos sin una GPU compatible, Piper y las voces del sistema siguen disponibles para la lectura de chat.

StreamVox conserva el procesador elegido en Voice Lab. CPU es el valor inicial en una instalación nueva. El worker comprueba CUDA y la VRAM disponible antes de cargar pesos en la GPU, también cuando recupera una elección guardada. La carga en memoria y la preparación de la voz se repiten al reiniciar el servicio.

### Preparación del siguiente mensaje

Con **Reproducción automática**, StreamVox puede preparar un mensaje admitido por la cola mientras se reproduce el anterior. Aplica a Piper, Voice Lab y personajes locales. Solo mantiene una preparación por adelantado y la descarta si cambia el siguiente mensaje, cambia su configuración de voz o caduca. Las voces del navegador, ElevenLabs y las demás APIs de voz se solicitan al llegar su turno.

Al cancelar una preparación de Voice Lab con el motor ya cargado, el worker tiene hasta cuatro segundos para terminar y descartar el audio sin perder el modelo caliente. La solicitud del mismo motor que sí se va a reproducir espera a que se libere ese turno.

El audio preparado se guarda en memoria. Para OBS, el estudio lo entrega al servicio local cuando comienza su turno. **Integraciones → Estado local** muestra el intervalo entre mensajes de la misma salida y si la última reproducción usó audio preparado. En el escritorio, el intervalo se mide entre el fin y el inicio que registra Web Audio. Para OBS se mide entre las confirmaciones de su fuente de navegador.

En la prueba controlada del escritorio, con 720 ms de espera de síntesis simulada y reproducción real en Web Audio, el intervalo bajó de **771 ms a 19 ms**. En la fuente de OBS se verificó con Kokoro que el segundo mensaje se sintetiza mientras suena el primero y se entrega una sola vez al llegar su turno.
