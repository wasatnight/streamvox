# Plataformas y salidas

Consulta el [tutorial de ElevenLabs, TikFinity, Twitch y Kick](CONNECT.md) para preparar una cuenta desde cero.

## Conectar Twitch

1. Abre [Twitch Developers](https://dev.twitch.tv/console/apps) y registra una aplicación de tipo **Público**. Registra exactamente `http://localhost:4793/v1/twitch/callback` como URL de redirección.
2. En StreamVox, abre **Integraciones → Twitch**, pega el **ID de cliente** y selecciona el idioma de lectura. Puedes dejar el canal vacío para usar el de la cuenta que vas a autorizar.
3. Pulsa **Preparar conexión** y luego **Autorizar en Twitch**. Completa el permiso y vuelve al estudio. El estado pasa a **Conectado** después de registrar la suscripción EventSub.
4. Envía un mensaje desde tu canal y confirma que aparece en el estudio. Para comprobar la moderación, envía otro que coincida con una regla y revisa el motivo mostrado. Selecciona **Reproducir cola** o activa la reproducción automática.

La aplicación solicita `user:read:chat` mediante OAuth con PKCE y escucha `channel.chat.message` a través de EventSub. El servicio conserva las credenciales solo durante su ejecución. Si reinicias el servicio, vuelve a autorizar la cuenta. [OAuth](https://dev.twitch.tv/docs/authentication/getting-tokens-oauth/) · [EventSub WebSocket](https://dev.twitch.tv/docs/eventsub/handling-websocket-events/)

## Conectar Kick

1. Configura el [gateway HTTPS](../services/gateway/README.md) con una aplicación en Kick Developers y el nombre de tu canal.
2. Asigna la URL y clave del gateway en el entorno del servicio de StreamVox. En **Integraciones → Kick**, elige el idioma y pulsa **Conectar Kick**.
3. Envía un mensaje en el chat del canal. El **Panel de control** muestra la plataforma de cada mensaje. Puedes dejar Twitch conectado a la vez y activar **Reproducción automática** para ambas plataformas.

Las reglas de moderación y asignaciones de voz por plataforma se ajustan en el estudio. La conexión se recupera automáticamente si el gateway vuelve a estar disponible.

## Colores y voces del chat

El nombre, el avatar y el fondo de los mensajes conservan el color asignado a cada cuenta durante la sesión. El botón **Chat concurrido** simula a 64 espectadores, incluidos usuarios que vuelven a escribir. Los iconos junto al nombre indican si el mensaje llegó de Twitch, Kick o TikTok LIVE. TikTok LIVE se identifica con una nota musical. OBS muestra el color del autor y el icono cuando se lee el mensaje.

Activa **Voces aleatorias** arriba en **Biblioteca de voces**. También puedes cambiar el modo en **Panel de control → Cola de voz → Voz del chat**. El modo aleatorio recorre las voces instaladas del idioma del mensaje que puedan sonar por la salida seleccionada. Las asignaciones de **Voice Studio** tienen prioridad. Seleccionar **Usar voz** en la biblioteca vuelve al modo de voz fija. El modo se guarda en las preferencias y al crear un perfil.

En **Cola de voz**, activa **Leer nombre del usuario** para que la voz lo anuncie antes del mensaje. El ajuste se aplica al iniciar la siguiente lectura y se guarda en las preferencias y los perfiles. La fuente de OBS mantiene el nombre y el mensaje visibles por separado.

## Crear una voz propia

Abre **Biblioteca de voces → Graba tu propia voz**. Pulsa **Preparar motor** para instalar Qwen3‑TTS en un entorno aislado del servicio de voz. La primera preparación descarga el modelo y sus dependencias de CPU. Puedes grabar mientras se prepara.

Elige español o inglés y selecciona el **Micrófono**. Si la lista solo muestra la opción predeterminada, pulsa **Mostrar micrófonos** y concede permiso. Lee las tres frases. Cada toma admite hasta nueve segundos. Si una toma queda muy baja o saturada, repítela. Ponle un nombre, confirma que es tu voz y selecciona **Guardar mi voz**. Puedes escuchar una muestra sintetizada o pulsar **Usar voz en el chat**. La voz queda disponible en la biblioteca y en **Voice Studio** para el idioma grabado.

La síntesis y las grabaciones se quedan en la PC. Elimina una voz y su referencia desde **Biblioteca de voces → Detalles de la voz → Quitar voz**. La latencia depende de la CPU y de la longitud del mensaje. [Modelo Qwen3‑TTS 0.6B Base](https://huggingface.co/Qwen/Qwen3-TTS-12Hz-0.6B-Base).

En Windows, acepta el permiso de StreamVox al usar el micrófono en Voice Lab. Si Windows tiene bloqueado el acceso de las aplicaciones de escritorio, habilítalo en **Configuración → Privacidad y seguridad → Micrófono**. Pulsa **Cargar modelo** antes de empezar el directo para adelantar la carga del motor.

El modo inicial usa CPU y FP32. Para probar CUDA FP32, configura `STREAMVOX_VOICE_LAB_CUDA_PYTHON` con el ejecutable de un entorno CUDA que ya tenga Qwen‑TTS 0.1.1. Selecciona **NVIDIA CUDA · FP32 experimental** en el panel del motor. La aplicación comprueba la GPU y la memoria antes de cambiar. Si falla la síntesis en GPU, vuelve a CPU. [Auditoría de latencia](PERFORMANCE.md).

## Reproducir o mostrar la voz en OBS

1. Abre **Integraciones → OBS** y pulsa **Crear URL de fuente**. Copia la URL privada completa, incluido el fragmento.
2. En OBS, agrega una **Fuente de navegador** y pega la URL. Para el recuadro puedes usar 840 × 260 como punto de partida.
3. Selecciona la salida en StreamVox con el reproductor detenido.
   - **Escritorio** reproduce la voz en la salida de tu sistema. La fuente de OBS recibe la presentación, y OBS puede captar el audio a través de su captura de escritorio.
   - **OBS** entrega el audio a la fuente de navegador. Activa **Controlar audio mediante OBS** para usar su mezclador. Si capturas el audio del escritorio también, deja la monitorización de esta fuente desactivada para evitar un retorno por el escritorio.
4. En la barra del reproductor, mueve el nivel de salida y observa el medidor. El control guarda un ajuste distinto para Escritorio y OBS. Con los motores que entregan WAV puedes amplificar hasta +12 dB antes del limitador. El medidor muestra el pico digital en dBFS. Con Web Speech se aplica la atenuación a la siguiente locución y el motor no entrega una señal para medir.
5. Si OBS bloquea el primer audio, abre **Interactuar** en la fuente, pulsa **Activar audio** y vuelve a reproducir el mensaje.

Puedes generar una URL de **Solo audio** que mantiene la señal y oculta el recuadro. La URL sirve para una fuente activa al mismo tiempo y se conserva al reiniciar el servicio. Si la compartiste, pulsa **Renovar URL** y reemplázala en OBS. La onda muestra la señal de la locución y el texto completo aparece mientras se reproduce. [Fuente de navegador de OBS](https://obsproject.com/kb/browser-source)

## Probar TikTok LIVE con TikFinity

1. Abre [TikFinity Desktop](https://tikfinity.zerody.one/) en la PC donde usas StreamVox. Configura tu cuenta y conecta el directo desde TikFinity.
2. En **Integraciones → TikTok LIVE**, marca **Habilitar TikTok LIVE experimental**, elige el idioma y pulsa **Conectar a TikFinity**.
3. Envía un comentario al directo. Comprueba que aparezca en **Chat del estudio** con la etiqueta TikTok LIVE y que pase por los filtros y la cola de voz. **Conectado a TikFinity** indica que StreamVox abrió el enlace local. El primer comentario confirma la recepción desde el directo.

StreamVox lee la [API local documentada por TikFinity](https://tikfinity.zerody.one/tiktok/obsoverlays), en el puerto 21213 de la misma PC. Recibe comentarios, nuevos seguidores y regalos. La cuenta y el directo se gestionan desde TikFinity. Cuando el proveedor se cierra, el conector reintenta hasta que selecciones **Desconectar TikTok LIVE**.

### Alertas de seguidores y regalos

1. En **Integraciones → TikTok LIVE → Alertas de TikTok LIVE**, elige **Nuevo seguidor** o **Regalos de TikTok**. Escribe el texto, ajusta la duración y el volumen, y sube un video MP4 o WebM y un sonido MP3, WAV u OGG. Puedes usar `{usuario}` y, en regalos, `{regalo}` y `{cantidad}`.
2. Activa la alerta y guarda la regla. Los archivos se guardan en el equipo al elegirlos. Cuando se adjunta un sonido independiente, el video se reproduce silenciado.
3. Usa **Vista previa** para probar en el estudio. Para **Probar en OBS**, abre la fuente de navegador ya configurada por StreamVox y recarga la página de esa fuente si estaba abierta desde una versión anterior. La vista previa y la prueba en OBS funcionan aunque la regla esté desactivada para el directo.

Las alertas de regalos se muestran al cerrar una racha y usan la cantidad final. La fuente puede reproducir un sonido de alerta mientras sigue leyendo el chat. Las alertas funcionan con los regalos nativos que recibe TikFinity. Los pagos de servicios externos requieren su propio conector.

El [catálogo público de TikTok](https://developers.tiktok.com/) y la [lista pública de eventos](https://developers.tiktok.com/docs/en/webhooks-events) revisados no documentan una suscripción general a comentarios LIVE. [TikTokLive](https://github.com/isaackogan/TikTokLive) y [TikTok-Live-Connector](https://github.com/zerodytrash/TikTok-Live-Connector) documentan clientes de terceros para el servicio interno de TikTok. StreamVox consume la interfaz local de TikFinity. El primer comentario de un directo confirma que llegan los eventos.
