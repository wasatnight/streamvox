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

El nombre y el avatar de cada cuenta tienen un color estable en el chat. Los iconos junto al nombre indican si el mensaje llegó de Twitch o Kick. OBS muestra el mismo color e icono cuando se lee el mensaje.

En **Panel de control → Cola de voz → Voz del chat**, elige **Una voz configurada** o **Todas en orden aleatorio**. El modo aleatorio recorre las voces instaladas del idioma del mensaje que puedan sonar por la salida seleccionada. Las asignaciones de **Voice Studio** tienen prioridad. El modo se guarda en las preferencias y al crear un perfil.

## Reproducir o mostrar la voz en OBS

1. Abre **Integraciones → OBS** y pulsa **Crear URL de fuente**. Copia la URL privada completa, incluido el fragmento.
2. En OBS, agrega una **Fuente de navegador** y pega la URL. Para el recuadro puedes usar 840 × 260 como punto de partida.
3. Selecciona la salida en StreamVox con el reproductor detenido.
   - **Escritorio** reproduce la voz en la salida de tu sistema. La fuente de OBS recibe la presentación, y OBS puede captar el audio a través de su captura de escritorio.
   - **OBS** entrega el audio a la fuente de navegador. Activa **Controlar audio mediante OBS** para usar su mezclador. Si capturas el audio del escritorio también, deja la monitorización de esta fuente desactivada para evitar un retorno por el escritorio.
4. En la barra del reproductor, mueve el nivel de salida y observa el medidor. El control guarda un ajuste distinto para Escritorio y OBS. Con Kokoro puedes amplificar hasta +12 dB antes del limitador. El medidor muestra el pico digital en dBFS. Con Web Speech se aplica la atenuación a la siguiente locución y el motor no entrega una señal para medir.
5. Si OBS bloquea el primer audio, abre **Interactuar** en la fuente, pulsa **Activar audio** y vuelve a reproducir el mensaje.

Puedes generar una URL de **Solo audio** que mantiene la señal y oculta el recuadro. La URL sirve para una fuente activa al mismo tiempo y se conserva al reiniciar el servicio. Si la compartiste, pulsa **Renovar URL** y reemplázala en OBS. La onda muestra la señal de la locución y el texto completo aparece mientras se reproduce. [Fuente de navegador de OBS](https://obsproject.com/kb/browser-source)

## Próximas fases

- TikTok LIVE · Fase 4. Evaluación de vías oficiales y del proyecto [TikTokLive](https://github.com/isaackogan/TikTokLive).
