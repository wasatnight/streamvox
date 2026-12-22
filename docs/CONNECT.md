# Conecta tus voces y el chat en StreamVox beta.8

Esta guía usa **StreamVox** en Windows 10 u 11 x64. En la primera apertura, espera a que se prepare el servicio local. La beta.8 se instala en paralelo con las ediciones anteriores y usa el puerto **4793**. [Descarga de beta.8](https://github.com/wasatnight/streamvox/releases/tag/v0.2.0-beta.8) · [Guía de Windows](WINDOWS.md)

- [ElevenLabs y créditos](#elevenlabs-y-créditos)
- [TikTok LIVE con TikFinity](#tiktok-live-con-tikfinity)
- [Twitch](#twitch)
- [Kick](#kick)
- [Prueba un chat en directo](#prueba-un-chat-en-directo)

## ElevenLabs y créditos

### Crea la clave

1. Entra en ElevenLabs y abre **MCP & API → API keys → Create Key**. Ponle un nombre, por ejemplo **StreamVox**. Si ya tienes una clave para StreamVox, edita sus permisos desde **⋯ → Edit**. [Guía de claves de ElevenLabs](https://elevenlabs.io/docs/help-center/technical/how-do-i-authorize-yourself-using-an-api-key)
2. Deja **Restrict Key** activado y asigna estos permisos.

   | Permiso | Selección | Para qué sirve |
   | --- | --- | --- |
   | **Text to Speech** | **Access** | Generar la muestra al pulsar **Escuchar**. |
   | **Voices** | **Read** | Consultar las voces compatibles con el plan gratuito. |
   | **User** | **Access** (opcional) | Mostrar el saldo de créditos del plan. |

3. Conserva los demás permisos en **No Access**. Pulsa **Create Key**, copia la clave completa y pégala solo en StreamVox. [Autenticación de ElevenLabs](https://elevenlabs.io/docs/api-reference/authentication)

### Conecta y escucha

1. En **Biblioteca de voces**, abre **ElevenLabs · Muestras manuales** en beta.8 o **ElevenLabs · Chat y muestras** en beta.8.1.
2. Pega tu clave en **Clave de API de ElevenLabs** y pulsa **Conectar durante esta sesión**. Al cerrar la app tendrás que volver a introducirla.
3. Elige un idioma o estilo y pulsa **Buscar voces de ElevenLabs**. Usa **Más resultados** si aparece. El catálogo muestra las voces de tu cuenta compatibles con el plan gratuito. La biblioteca comunitaria requiere un plan de pago para usarla por API. [Disponibilidad de voces en la API](https://elevenlabs.io/docs/overview/capabilities/text-to-speech)
4. En **Salida de la muestra**, elige **Escritorio**. Revisa el costo estimado que aparece junto a la voz y pulsa **Escuchar**. Ajusta el nivel con el mezclador de escritorio.
5. Para probar en OBS, abre **Integraciones → OBS → Crear URL de fuente** y pega la URL completa en una **Fuente de navegador** de OBS en la misma PC. Cuando StreamVox detecte la fuente, vuelve al panel de ElevenLabs, elige **OBS** y pulsa **Escuchar**. [Fuente de navegador de OBS](https://obsproject.com/kb/browser-source)

### Consulta el saldo

- El recuadro **Créditos de ElevenLabs** muestra cuántos créditos quedan del total del plan. Se actualiza después de cada muestra y puedes pulsar **Actualizar saldo**. Si no aparece el saldo, revisa **User → Access**. [Consulta de suscripción](https://elevenlabs.io/docs/api-reference/user/subscription/get/)
- Buscar voces y consultar el saldo no consume créditos de síntesis. Al pulsar **Escuchar**, StreamVox envía una frase fija a ElevenLabs. La frase en español, «Tu comunidad nunca había sonado así.», tiene 36 caracteres y muestra un estimado de **18 créditos** con Flash v2.5. [Tarifa por carácter](https://elevenlabs.io/pricing)
- Si aparece un aviso de permisos al reproducir, revisa **Text to Speech → Access**. Si una búsqueda queda vacía, vuelve a **Todos** en idioma y estilo y borra el término.
- El instalador público beta.8 ofrece muestras manuales de ElevenLabs. La rama de prueba beta.8.1 añade [lectura de chat con autorización y presupuesto](ELEVENLABS-LIVE.md). Con su modelo instalado, Piper sintetiza sin internet ni créditos de ElevenLabs.

## TikTok LIVE con TikFinity

1. Instala [TikFinity Desktop](https://tikfinity.zerody.one/) en la misma PC que StreamVox. Configura tu cuenta y, cuando estés en directo, conecta TikFinity a tu TikTok LIVE.
2. En StreamVox, abre **Integraciones → TikTok LIVE**. Marca **Habilitar TikTok LIVE experimental**, elige **Idioma de TikTok LIVE** y pulsa **Conectar a TikFinity**.
3. Cuando aparezca **Conectado a TikFinity**, deja ambas apps abiertas. Envía un comentario nuevo al directo desde otra cuenta y comprueba que aparezca en **Panel de control → Chat del estudio** con el icono de TikTok LIVE.
4. Para configurar alertas, abre **Integraciones → TikTok LIVE → Alertas de TikTok LIVE**. Elige **Nuevo seguidor** o **Regalos de TikTok**, agrega el texto, video o sonido y guarda. Usa **Vista previa** o **Probar en OBS** antes del directo.

**Conectado a TikFinity** confirma el enlace local. El comentario de prueba confirma que están llegando eventos del directo. Si ves **Esperando TikFinity**, verifica que TikFinity Desktop siga abierto y tenga conectado el directo. La API local de eventos escucha en el puerto **21213**. [API de eventos de TikFinity](https://tikfinity.zerody.one/tiktok/obsoverlays)

## Twitch

1. Verifica tu correo y habilita la autenticación en dos pasos. En [Twitch Developers → Aplicaciones](https://dev.twitch.tv/console/apps), pulsa **Register Your Application**. Ponle un nombre único, como **StreamVox de tuusuario**, y elige el tipo de cliente **Público**.
2. En **OAuth Redirect URLs**, añade **http://localhost:4793/v1/twitch/callback** con **Añadir** y guarda. Si ya tienes una aplicación pública para otra beta, agrega esta URL a la misma aplicación para conservar los dos callbacks.
3. En la lista de aplicaciones, abre **Manage** y copia el **Client ID**.
4. En **StreamVox → Integraciones → Twitch**, pégalo en **ID de cliente de Twitch**. Elige el idioma del chat. Deja vacío **Canal (opcional)** si quieres usar el canal de la cuenta que vas a autorizar.
5. Pulsa **Preparar conexión → Autorizar en Twitch**, concede el permiso en el navegador y vuelve a StreamVox. Cuando aparezca **Conectado**, envía un mensaje al canal y verifica que llegue al estudio.

Si Twitch rechaza la URL, verifica que esté registrada con **localhost**, el puerto **4793** y la ruta **/v1/twitch/callback**. Autoriza de nuevo cada vez que reinicies el servicio local. [Registro de apps de Twitch](https://dev.twitch.tv/docs/authentication/register-app/) · [OAuth con PKCE](https://dev.twitch.tv/docs/authentication/getting-tokens-oauth/) · [EventSub](https://dev.twitch.tv/docs/eventsub/handling-websocket-events/)

## Kick

Kick envía el chat a un **gateway HTTPS** que se despliega aparte. Si ya tienes un gateway para tu canal, pide su URL y su clave y continúa en **Conecta StreamVox**.

### Prepara el gateway

1. En [Kick Developers](https://kick.com/settings/developer), habilita la autenticación en dos pasos, crea una aplicación y activa **Enable Webhooks**. Registra la URL HTTPS pública con **/v1/kick/webhook** al final. Ejemplo **https://kick-relay.example.org/v1/kick/webhook**.
2. En el servidor, copia **services/gateway/.env.example** a **.env**. Rellena **STREAMVOX_KICK_CLIENT_ID**, **STREAMVOX_KICK_CLIENT_SECRET**, **STREAMVOX_KICK_CHANNEL** con el nombre del canal sin la URL y **STREAMVOX_KICK_RELAY_KEY** con una clave exclusiva del gateway.
3. Ejecuta el gateway y colócalo detrás de un proxy HTTPS. La [guía del gateway](../services/gateway/README.md) incluye los comandos para Docker y Python y un ejemplo de proxy. Guarda el secreto de Kick en el servidor.
4. Comprueba desde fuera del servidor que **GET /health** devuelve **204** en tu dominio. Cuando conectes StreamVox, el gateway registra o reutiliza la suscripción **chat.message.sent**. [Webhooks de Kick](https://github.com/KickEngineering/KickDevDocs/blob/main/events/introduction.md)

### Conecta StreamVox

1. Cierra **StreamVox**. En el menú Inicio de Windows, busca **Editar las variables de entorno de tu cuenta**.
2. Añade estas dos variables **de usuario**.

   | Variable | Valor |
   | --- | --- |
   | **STREAMVOX_KICK_RELAY_URL** | La URL del gateway sin la ruta del webhook. Ejemplo **https://kick-relay.example.org**. |
   | **STREAMVOX_KICK_RELAY_KEY** | La misma clave configurada en el gateway. |

3. Guarda y vuelve a abrir **StreamVox**. En **Integraciones → Kick**, elige **Idioma de Kick** y pulsa **Conectar Kick**.
4. Envía un mensaje en el canal configurado y busca el icono de Kick en **Chat del estudio**. Si sigue diciendo **Falta configurar el gateway**, comprueba ambas variables y abre de nuevo la aplicación.

## Prueba un chat en directo

1. En **Biblioteca de voces**, filtra por **Piper**, instala una voz para el idioma del chat y pulsa **Usar voz**.
2. Envía un mensaje desde Twitch, Kick o TikTok LIVE. Busca el mensaje en **Panel de control → Chat del estudio** y comprueba que entre en la **Cola de voz**.
3. Pulsa **Reproducir cola**. Cuando se escuche al nivel esperado, activa **Reproducción automática**. Si un mensaje muestra un motivo de bloqueo, revisa las reglas en **Moderación**.

