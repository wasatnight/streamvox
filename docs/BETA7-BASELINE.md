# Línea base de StreamVox beta.7 para beta.8

**Línea base oficial aprobada.** Se conservan las 25 mediciones originales por frase, con SHA-256 `c184793998b0e056686fee6cc75675ad48aea1bb67c2567b336dd8c60afd0198`. [CSV oficial](benchmarks/beta7-windows-x64.csv) · [Plan técnico de beta.8](BETA8-TECHNICAL-PLAN.md)

Medición del 8 de diciembre de 2026 en Windows 11 Pro x64, Ryzen 7 3700X de 16 hilos, 32 GiB de RAM y NVIDIA RTX 2060 de 6 GiB con el controlador 621.47. La candidata usa los runtimes y modelos que ya estaban en el equipo. Para Voice Lab se utilizó Qwen3-TTS 0.6B Base con el Python CUDA existente, PyTorch 2.8.0+cu126 y Qwen-TTS 0.1.1.

## Instalación y arranque

Se instaló beta.6 en E: y después se ejecutó una variante de prueba de su actualización a beta.7. Las variantes de Inno usan un mismo identificador de prueba, una carpeta separada y suprimen el acceso directo de Inicio. Se verificó que el lanzador de beta.6 coincide con el binario de la instalación personal. Los 44 archivos de la aplicación beta.7 instalada coincidieron con los que se prepararon para el instalador candidato. Se cotejaron los SHA-256 de los instaladores originales.

El perfil aislado conservó el volumen 0,37 y el perfil de transmisión que se habían guardado en el WebView2 de beta.6. Los hashes de 12 archivos coincidieron antes y después del instalador, incluidos modelos de Kokoro y Piper, la base de modelos, el enlace de OBS de prueba, referencias de voz sintéticas y marcadores de runtimes. Beta.7 volvió a leer las voces disponibles. La instalación personal conservaba el binario y registro de beta.6 al terminar la actualización aislada.

El backend instalado rechazó el origen de Vite en el puerto 5173 con HTTP 403 y una consulta de disponibilidad sin el token de escritorio con HTTP 404. En una prueba con solo rutas de Windows en `PATH` y las variables de Python de desarrollo apuntando a un directorio inexistente, el estudio renderizó en 2,63 s y Piper entregó un WAV. Se usaron el runtime y los modelos existentes. Los modos fuera de línea del runtime y del repositorio de modelos estuvieron activos durante la medición.

## Latencia hasta recibir el WAV

Cada motor inició en un proceso nuevo. Se midió la solicitud HTTP local hasta recibir un WAV completo, con frases cortas en español a velocidad 1. La mediana en caliente usa cinco frases nuevas para Kokoro, Piper y el personaje, y dos para Qwen. La última solicitud repitió la frase anterior. El resultado de Qwen en caché se informa aparte. La medición excluye la espera en cola, la decodificación de Web Audio y el instante en que suena el audio en escritorio u OBS. El sistema operativo pudo conservar archivos en su caché entre ejecuciones.

| Motor y dispositivo | Primer mensaje | Mensajes nuevos, mediana | Rango en caliente | Frase repetida |
| --- | ---: | ---: | ---: | ---: |
| Kokoro FP32, Dora, CPU | 2.971,73 ms | 721,35 ms | 651,44–806,18 ms | 646,50 ms |
| Piper, Ald, CPU | 874,15 ms | 113,84 ms | 100,07–155,93 ms | 98,23 ms |
| Personaje de terror, Kokoro FP32, CPU | 3.037,33 ms | 729,32 ms | 684,50–761,13 ms | 682,46 ms |
| Voice Lab, Qwen FP32, RTX 2060 | 23.018,55 ms | 7.122,29 ms | 6.684,84–7.559,73 ms | 2,39 ms en caché |

Una corrida separada del mismo motor Qwen, sin WebView2 ni HTTP, recibió el primer WAV a los 92,23 s y dos mensajes nuevos a los 9,63 y 6,56 s. El primer mensaje frío de ambas corridas tuvo tiempos de arranque del worker distintos. El valor de caché se obtuvo con el mismo texto y perfil. Ninguna corrida de Qwen cambió a CPU para sintetizar. CUDA Graphs queda fuera de esta medición.

## Recursos y cierre

La CPU se expresa como proporción de los 16 hilos lógicos del equipo. RSS y memoria privada se sumaron en el árbol del lanzador, WebView2, Python y sus workers. El muestreo de procesos se hizo aproximadamente cada 100 ms. El dato de VRAM es el total de la tarjeta medido con `nvidia-smi`, que incluye el escritorio y otros programas. Las ventanas breves, en especial Piper, pueden tener pocos puntos.

| Motor | CPU pico | RAM residente pico | Memoria privada pico | VRAM inicial → pico | GPU pico |
| --- | ---: | ---: | ---: | ---: | ---: |
| Kokoro FP32 | 24,59 % | 929 MiB | 1.352 MiB | 1.054 → 1.132 MiB | 20 % |
| Piper Ald | 56,29 % | 652 MiB | 1.088 MiB | 1.121 → 1.122 MiB | 11 % |
| Personaje de terror | 25,51 % | 929 MiB | 1.354 MiB | 1.098 → 1.124 MiB | 17 % |
| Voice Lab CUDA | 24,51 % | 3.168 MiB | 10.656 MiB | 1.096 → 5.830 MiB | 47 % |

Los tres primeros arranques de la tanda de síntesis renderizaron el estudio en 2,60–2,61 s. Los cierres comprobados dejaron libre el puerto 4783, retiraron el registro de la instancia y terminaron sus procesos hijos. Al terminar se retiró el registro de la instalación temporal. La VRAM pico de Qwen deja un margen estrecho en esta GPU para un juego y OBS.

## Referencias para beta.8

- En las condiciones de la tanda, Piper en caliente quedó por debajo de 500 ms hasta WAV. Kokoro y sus personajes superaron 500 ms y quedaron por debajo de 1,5 s en los mensajes posteriores.
- Los mensajes nuevos de Qwen CUDA superaron 1,5 s. El WAV en caché se evalúa por separado.
- El objetivo de arranque por debajo de 3 s se alcanzó en la tanda con dependencias preparadas. Se deben medir por separado el primer arranque tras reiniciar Windows y el tiempo hasta audio audible durante una transmisión.

Los registros, el CSV por frase, las muestras de recursos y las evidencias de actualización se conservan en `E:\StreamVox\beta.7-review\final-validation-51a2d95e`. El instalador original cotejado tiene SHA-256 `6420bfe83894037832a4a6f6be3fbd377e3d5d173c26e4ae2650dbf744576200`.
