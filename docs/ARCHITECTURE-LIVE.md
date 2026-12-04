# Integraciones locales

## Twitch

La API loopback emite una URL oficial de autorización con un estado de un solo uso y un desafío PKCE S256. Intercambia el código en el servicio, valida la identidad y obtiene el canal. El frontend recibe estado y mensajes normalizados. Los tokens y el verificador permanecen en memoria del servicio.

EventSub se conecta al host oficial, se suscribe tras recibir el mensaje de bienvenida, procesa los fallos y renueva credenciales cuando corresponde. La transferencia de sesión conserva la escucha anterior hasta que responde el nuevo socket. La deduplicación usa el ID original del mensaje al recibir chat compartido. El estudio consume un cursor de eventos recientes y aplica la misma moderación de texto, selección de voz y cola del simulador. El idioma de Twitch se elige por canal, sesión de autorización y preferencia del operador.

## OBS

El servicio local emite una URL con un token en su fragmento. La fuente lo envía en un encabezado de autorización y recibe el estado de la locución. El servicio conserva el token en el archivo local de ejecución y permite renovarlo. La fuente que adquirió la concesión recibe el audio, estado y metadatos mientras se mantenga activa. Las solicitudes del mismo equipo sin token reciben un rechazo. El clip y el texto de la locución son temporales y quedan en RAM.

En Escritorio, Web Audio reproduce Kokoro y alimenta el medidor y la onda. La fuente de OBS recibe una presentación y muestras de la onda. En la ruta OBS, el servicio entrega el WAV directamente a la fuente, que reproduce el clip y devuelve estado, onda y pico. La aplicación no inicia una fuente de Web Audio en el escritorio para esa locución. Ambos destinos Kokoro usan ganancia y limitador antes de medir la señal.

El modo de solo audio usa la misma fuente y omite el recuadro. El control de salida es por destino y actúa sobre la señal de voz de StreamVox. El mezclador de OBS y el volumen del sistema siguen disponibles como etapas posteriores de la cadena.
