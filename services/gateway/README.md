# Gateway de Kick

El gateway se instala por separado del servicio de voz. Recibe `chat.message.sent`, comprueba la firma de Kick y entrega mensajes del canal configurado a sesiones autenticadas de StreamVox. Las sesiones y el búfer de 45 segundos están en memoria. Usa un proceso por gateway y un gateway por canal.

## Preparar Kick

1. Habilita 2FA en la cuenta de Kick y crea una aplicación en [Kick Developers](https://kick.com/settings/developer). Si el formulario exige una URL de redirección, registra una URL HTTPS que controles. El gateway obtiene su token de aplicación directamente de Kick.
2. Activa **Enable Webhooks** y registra la URL pública HTTPS con la ruta `/v1/kick/webhook`. Por ejemplo, `https://kick-relay.example.org/v1/kick/webhook`.
3. En el servidor, copia `.env.example` a un archivo privado `.env`. Asigna el ID y secreto de esa aplicación, el nombre de canal sin URL y una clave exclusiva del gateway. Puedes generar la clave con `python -c "import secrets; print(secrets.token_urlsafe(32))"`.

Kick permite suscribir este evento con un token de aplicación. El gateway obtiene y renueva ese token con el secreto de Kick, resuelve el canal desde la API y registra o reutiliza la suscripción de ese canal cuando se conecta un estudio. Los secretos de Kick se guardan en el servidor. [Eventos oficiales de Kick](https://github.com/KickEngineering/KickDevDocs/blob/main/events/introduction.md).

## Ejecutar el gateway

Desde `services/gateway`, compila y ejecuta la imagen.

```sh
docker build -t streamvox-kick-gateway .
docker run --rm --env-file .env -p 127.0.0.1:8787:8787 streamvox-kick-gateway
```

Expón el servicio mediante un proxy HTTPS que escuche en el dominio registrado en Kick, con verificación TLS normal. Si Caddy corre en el mismo servidor, un sitio mínimo sería:

```caddyfile
kick-relay.example.org {
  reverse_proxy 127.0.0.1:8787
}
```

Sin Docker, instala `requirements.txt` en Python 3.12, exporta las variables del gateway y ejecuta `python -m uvicorn gateway:create_app --factory --host 127.0.0.1 --port 8787 --no-access-log --limit-concurrency 64` desde esta carpeta.

`GET /health` devuelve 204 cuando el proceso responde. Prueba primero ese endpoint desde fuera del servidor, después conecta StreamVox y envía un mensaje en el canal registrado. La confirmación de suscripción en el estudio puede aparecer antes del primer webhook.

## Conectar el estudio

Configura `STREAMVOX_KICK_RELAY_URL` con el origen HTTPS público sin ruta y `STREAMVOX_KICK_RELAY_KEY` con la misma clave del gateway, en el entorno que inicia el servicio local de StreamVox. Abre **Integraciones → Kick**, elige el idioma y pulsa **Conectar Kick**. Comprueba la recepción y la cola desde el panel de control.

Si StreamVox y el proxy están en la misma máquina, el estudio puede usar el origen interno `http://127.0.0.1:8787`. Kick sigue enviando los webhooks a la URL HTTPS pública.

Una desconexión invalida únicamente la sesión del estudio. El gateway conserva su suscripción de Kick para la próxima conexión y descarta el chat cuando no hay sesiones válidas. Para detener los webhooks definitivamente, desactívalos en Kick Developers y elimina la suscripción en Kick.
