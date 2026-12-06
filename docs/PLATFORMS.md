# Plataformas y salidas

## Conectar Twitch

1. Abre [Twitch Developers](https://dev.twitch.tv/console/apps) y registra una aplicación de tipo **Público**. Registra exactamente `http://localhost:4783/v1/twitch/callback` como URL de redirección.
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

## Reproducir o mostrar la voz en OBS

1. Abre **Integraciones → OBS** y pulsa **Crear URL de fuente**. Copia la URL privada completa, incluido el fragmento.
2. En OBS, agrega una **Fuente de navegador** y pega la URL. Para el recuadro puedes usar 840 × 260 como punto de partida.
3. Selecciona la salida en StreamVox con el reproductor detenido.
   - **Escritorio** reproduce la voz en la salida de tu sistema. La fuente de OBS recibe la presentación, y OBS puede captar el audio a través de su captura de escritorio.
   - **OBS** entrega el audio a la fuente de navegador. Activa **Controlar audio mediante OBS** para usar su mezclador. Si capturas el audio del escritorio también, deja la monitorización de esta fuente desactivada para evitar un retorno por el escritorio.
4. En la barra del reproductor, mueve el nivel de salida y observa el medidor. El control guarda un ajuste distinto para Escritorio y OBS. Con Kokoro puedes amplificar hasta +12 dB antes del limitador. El medidor muestra el pico digital en dBFS. Con Web Speech se aplica la atenuación a la siguiente locución y el motor no entrega una señal para medir.
5. Si OBS bloquea el primer audio, abre **Interactuar** en la fuente, pulsa **Activar audio** y vuelve a reproducir el mensaje.

Puedes generar una URL de **Solo audio** que mantiene la señal y oculta el recuadro. La URL sirve para una fuente activa al mismo tiempo y se conserva al reiniciar el servicio. Si la compartiste, pulsa **Renovar URL** y reemplázala en OBS. La onda muestra la señal de la locución y el texto completo aparece mientras se reproduce. [Fuente de navegador de OBS](https://obsproject.com/kb/browser-source)

## Probar TikTok LIVE con TikFinity

1. Abre [TikFinity Desktop](https://tikfinity.zerody.one/) en la PC donde usas StreamVox. Configura tu cuenta y conecta el directo desde TikFinity.
2. En **Integraciones → TikTok LIVE**, marca **Habilitar TikTok LIVE experimental**, elige el idioma y pulsa **Conectar a TikFinity**.
3. Envía un comentario al directo. Comprueba que aparezca en **Chat del estudio** con la etiqueta TikTok LIVE y que pase por los filtros y la cola de voz. **Conectado a TikFinity** indica que StreamVox abrió el enlace local. El primer comentario confirma la recepción desde el directo.

StreamVox lee la [API local documentada por TikFinity](https://tikfinity.zerody.one/tiktok/dapi), en el puerto 21213 de la misma PC. Lee solo comentarios y mantiene los eventos recientes en memoria. La cuenta y el directo se gestionan desde TikFinity. Cuando el proveedor se cierra, el conector reintenta hasta que selecciones **Desconectar TikTok LIVE**.

El [catálogo público de TikTok](https://developers.tiktok.com/) y la [lista pública de eventos](https://developers.tiktok.com/docs/en/webhooks-events) revisados no documentan una suscripción general a comentarios LIVE. [TikTokLive](https://github.com/isaackogan/TikTokLive) y [TikTok-Live-Connector](https://github.com/zerodytrash/TikTok-Live-Connector) documentan clientes de terceros para el servicio interno de TikTok. StreamVox consume la interfaz local de TikFinity. La prueba con un directo real queda pendiente.
