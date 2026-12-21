# StreamVox beta.8 · Plan técnico

El objetivo es reducir el tiempo desde que un mensaje se admite hasta que empieza a sonar, sin degradar la voz ni competir con el juego u OBS. Se conserva Charcoal / Glass Portrait. Este documento describe trabajo futuro. La referencia oficial son las 25 observaciones de beta.7 en Windows 11, Ryzen 7 3700X y RTX 2060 de 6 GiB. [Línea base de beta.7](BETA7-BASELINE.md)

## Métodos y criterios de aceptación

| Indicador | Referencia beta.7 | Objetivo de beta.8 |
| --- | --- | --- |
| Arranque con dependencias disponibles | 2,60–2,63 s en la tanda aislada | P95 por debajo de 3 s en arranques repetidos. |
| Motor ligero precargado | Piper 114 ms, Kokoro FP32 721 ms, personaje 729 ms hasta WAV completo, medianas | P95 de síntesis hasta WAV inferior a 500 ms en el perfil ligero. Medir el inicio audible por separado. |
| Voz de IA precargada | Qwen FP32 CUDA 7,12 s para mensajes nuevos, mediana | Explorar inicio del primer audio por debajo de 1,5 s. Publicar por separado el tiempo a WAV completo y el RTF. |
| Primer mensaje frío | Piper 0,87 s, Kokoro 2,97 s y Qwen 23,02 s en la tanda principal | Reducir el P50 y P95 respecto de la línea base repetida. Separar arranque, carga, referencia, inferencia, códec y salida. |
| Recursos y estabilidad | Qwen alcanzó 5.830 MiB de VRAM total. Cero procesos de prueba restantes | Cero descargas duplicadas, cero procesos restantes y margen de memoria para el juego y OBS. |

Registrar inicio de admisión, espera, comienzo y fin de síntesis, primer bloque reproducible, inicio en Web Audio y confirmación de la fuente de OBS. Conservar contexto de motor, modelo, dispositivo, longitud de texto, selección y caída de motor. Distinguir nuevo texto de la caché de audio, primer arranque tras reiniciar Windows, primera síntesis del proceso, modelo preparado y referencia preparada. Exigir al menos 30 mensajes nuevos por combinación y 10 arranques, con percentiles y número de muestras. Conservar la serie pequeña original de beta.7 y obtener una repetición con el mismo protocolo antes de declarar una regresión.

## Smart Voice Engine

- Un coordinador detrás de las rutas actuales de síntesis y precarga elige un plan por mensaje. Sus entradas son la voz seleccionada, idioma, dispositivo admitido, modelos verificados, tiempo estimado, cola y presupuesto de CPU, RAM y VRAM. El perfil de directo fija si permite otra voz local compatible, qué alternativas acepta y el límite de espera. Las voces personales y el significado de cada asignación se conservan cuando el operador exige coincidencia.
- Cada motor declara capacidad e identidad de artefacto y pasa por estados frío, preparando, listo, ocupado, inactivo y descargando de memoria. Mantener una carga en vuelo por identidad para que varias solicitudes compartan la misma preparación. Las peticiones de muestra, directo y preparación tienen prioridades explícitas.
- Al abrir Modo Directo, preparar el motor y la referencia que usa el perfil activo. Preparar como máximo el siguiente mensaje cuando la salida pueda consumirlo. Cancelar al cambiar perfil, voz, destino, idioma, prioridad o reglas, al pausar o expirar la entrada, y al cerrar la app. Una generación obsoleta se descarta antes de publicar audio o confirmar métricas.
- Atender moderación, caducidad y límites de cola antes de iniciar inferencia. Respetar el orden habitual a igualdad de prioridad y usar envejecimiento acotado para evitar que se posterguen indefinidamente los mensajes ordinarios. Conservar las opciones de pausa, salto, silencio y niveles por destino. Registrar la razón de selección, degradación o descarte.

## Memoria, juego y OBS

Medir RAM privada y residente del árbol, presión de memoria del sistema, VRAM total y libre, y memoria asignada y reservada por PyTorch. Tratar las lecturas WDDM globales como contexto. Mantener reservas para el juego y OBS configurables a partir de mediciones, con histéresis y un tiempo mínimo entre cambios para evitar expulsar y recargar el mismo motor. Los umbrales actuales de Qwen, 4.800 MiB libres en CUDA FP32 y 4.400 MiB para CUDA Graphs, son referencias de seguridad que se ajustarán con datos de carga simultánea.

Si se agota el margen, cancelar la precarga y liberar primero los pesos o workers inactivos sin trabajos ni reproducciones pendientes. Mantener un tiempo de inactividad por motor, más largo para el motor principal, y evacuar con prioridad a los menos recientes. Comprobar que el proceso cerró y liberó memoria antes de admitir otra carga. Durante la síntesis activa, conservar la ejecución mientras haya margen. Si se requiere degradación, volver al mismo modelo por CPU o al motor autorizado en el perfil. Límite de recuperación por mensaje para impedir reinicios en bucle.

El banco de prueba combina escritorio en reposo, OBS grabando una escena, juego con límite de FPS y juego más OBS con los mismos ajustes de codificación. Registrar FPS y P95 de frame time, cuadros perdidos por render o codificación, uso global de GPU, latencia de mensajes y cortes de voz. Los umbrales se fijan después de obtener una línea base sin StreamVox para cada carga. Una configuración que pierda audio o degrade de forma reproducible el frame time queda detrás de una opción experimental.

## Experimentos Qwen y precisión

1. **FP32 de referencia.** Separar tiempo de importación, carga, captura de grafos, construcción de referencia, generación y decodificación. Reutilizar el worker y la referencia por voz, preparar antes del primer mensaje y medir CUDA FP32 normal y CUDA Graphs como variantes distintas. Comparar calidad, memoria reservada y tiempo a WAV con el mismo corpus y las mismas condiciones.
2. **FP16 y precisión mixta.** Turing permite operaciones FP16, pero se documentó un fallo de inferencia Qwen en RTX 2060. Probar en worker descartable por dispositivo y versión. Empezar con módulos seleccionados y acumulación o códec FP32, y comprobar audio finito, duración, silencios, recortes, pronunciación y estabilidad en una secuencia prolongada. Un fallo del dispositivo exige reiniciar ese worker antes de intentar FP32. [Incidencia Qwen en RTX 2060](https://github.com/QwenLM/Qwen3-TTS/issues/43), [guía de cómputo de NVIDIA](https://docs.nvidia.com/cuda/archive/13.4.2/cuda-programming-guide/05-appendices/mathematical-functions.html)
3. **BF16.** La aceptación del tipo por PyTorch puede incluir emulación. Consultar el soporte nativo sin emulación y mantener BF16 fuera de la ruta automática en la RTX 2060. Usar una GPU con soporte nativo para comparar y registrar el resultado aparte. [Comprobación de PyTorch](https://docs.pytorch.org/docs/stable/generated/torch.cuda.is_bf16_supported.html)
4. **Cuantización.** Ensayar pesos INT8 en capas lineales del generador, con componentes sensibles en FP32. Evaluar NF4 o INT4 como experimento posterior. Validar versión de PyTorch, controladores y ruedas Windows antes de probar compatibilidad de Qwen; que el backend soporte Turing no garantiza que todas las operaciones del modelo sean compatibles. Para Kokoro, comparar sus pesos ONNX INT8 y FP32 ya instalados. Mantener artefactos experimentales aislados, con licencia y hashes por versión. [Compatibilidad de bitsandbytes](https://huggingface.co/docs/bitsandbytes/main/en/installation), [cuantización ONNX Runtime](https://onnxruntime.ai/docs/performance/model-optimizations/quantization.html)
5. **Entrega progresiva.** Experimentar con bloques que se generan antes del WAV completo. Medir retraso inicial, ritmo de generación y huecos audibles. Exigir un búfer inicial medido, secuencia y cancelación de bloques, confirmación de inicio en escritorio y OBS y una ruta de retorno al WAV actual. Distinguir inicios rápidos con pausas de mejoras sostenidas.

## Monitor integrado y entregas

El monitor mostrará cola, fase de la locución, motor elegido, memoria CPU/GPU, motivo de caída y tiempos de arranque, síntesis y reproducción. Usará componentes existentes de Charcoal / Glass Portrait y un búfer local acotado. La exportación diagnóstica conservará métricas y versiones, con texto del chat, enlaces privados, credenciales y grabaciones excluidos por defecto.

1. Instrumentar de extremo a extremo y repetir el banco con juego y OBS.
2. Probar precarga y precancelación con Piper, Kokoro y personajes. Verificar cambios rápidos de perfil, límites y reintentos.
3. Integrar control de recursos y liberación de inactivos. Probar la recuperación tras cerrar, suspender, estresar la VRAM y desconectar OBS.
4. Comparar rutas Qwen y aprobar cada modo según calidad, memoria y tiempo. Mantener FP32 como referencia hasta demostrar equivalencia.
5. Exponer el monitor y la selección automática después de comprobar que la ruta manual queda disponible y la elección automática se explica.

El catálogo, las voces existentes y los perfiles de usuario siguen disponibles en el plan. Los cambios de integración sugeridos por la auditoría de licencias se evalúan por separado antes de diseñar la distribución definitiva.
