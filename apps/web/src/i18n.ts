import type { Language } from '../../../packages/types';
import { useStudio } from './store';
export type Translate = (es: string, en: string) => string;
export function useCopy(): Translate {
  const language = useStudio(state => state.language);
  return (es, en) => language === 'en' ? en : es;
}
const samples: Record<string, string> = {
  es: 'Tu comunidad nunca había sonado así.', en: 'Your community has never sounded like this.',
  fr: 'Bonjour, bienvenue dans le direct.', hi: 'नमस्ते, लाइव प्रसारण में आपका स्वागत है।',
  it: 'Ciao, benvenuti nella diretta.', ja: 'こんにちは、配信へようこそ。',
  pt: 'Olá, boas-vindas à transmissão.', zh: '大家好，欢迎来到直播间。',
};
export const sample = (language: string) => samples[language] ?? '1, 2, 3.';
export function displayLanguage(code: string, language: Language): string {
  try {
    return new Intl.DisplayNames([language], { type: 'language' }).of(code) ?? code;
  } catch {
    return code;
  }
}
export const platformName = { twitch: 'Twitch', kick: 'Kick', tiktok: 'TikTok LIVE' };
const reasons: Record<string, [string, string]> = {
  bot: ['Bot bloqueado', 'Blocked bot'], muted: ['Usuario silenciado', 'Muted user'],
  deny: ['Usuario en lista negra', 'User on deny list'], allow: ['Fuera de la lista blanca', 'User outside allow list'],
  platform: ['Plataforma filtrada', 'Filtered platform'], role: ['Rol filtrado', 'Filtered role'],
  command: ['Comando omitido', 'Command skipped'], words: ['Expresión bloqueada', 'Blocked expression'],
  long: ['Mensaje demasiado largo', 'Message too long'], repeated: ['Caracteres repetitivos', 'Repeated characters'],
  duplicate: ['Mensaje duplicado', 'Duplicate message'], cooldown: ['Pausa global', 'Global cooldown'],
  userCooldown: ['Pausa por usuario', 'User cooldown'], empty: ['Sin texto para leer', 'No readable text'],
  queueFull: ['Cola llena', 'Queue full'],
};
const issues: Record<string, [string, string]> = {
  voice_lab_setup: ['El motor local no se pudo preparar. Comprueba tu conexión y vuelve a intentarlo.', 'The local engine could not be prepared. Check your connection and try again.'],
  voice_lab_model: ['Prepara primero el motor de Voice Lab.', 'Prepare the Voice Lab engine first.'],
  voice_lab_name: ['Escribe un nombre para tu voz.', 'Enter a name for your voice.'],
  voice_lab_limit: ['Quita una voz personal de la biblioteca para guardar otra.', 'Remove a personal voice from the library before saving another.'],
  voice_lab_synthesis: ['No se pudo generar audio con esta voz. Vuelve a probar desde Voice Lab.', 'This voice could not generate audio. Try again from Voice Lab.'],
  voice_lab_mic: ['Comprueba que el micrófono esté disponible y vuelve a grabar.', 'Check that your microphone is available and record again.'],
  voice_lab_mic_missing: ['El micrófono seleccionado no está disponible. Elige otro o vuelve a conectarlo.', 'The selected microphone is unavailable. Choose another one or reconnect it.'],
  voice_lab_mic_unreadable: ['Windows no pudo abrir el micrófono. Revisa el permiso de las aplicaciones de escritorio y si otro programa lo está usando.', 'Windows could not open the microphone. Check desktop app permissions and whether another program is using it.'],
  voice_lab_cuda_unavailable: ['CUDA no está disponible en el entorno opcional. Puedes seguir usando CPU.', 'CUDA is unavailable in the optional runtime. You can keep using CPU.'],
  voice_lab_cuda_memory: ['Para iniciar esta prueba, libera al menos 4800 MiB de VRAM o usa CPU.', 'To start this test, free at least 4800 MiB of VRAM or use CPU.'],
  voice_lab_cuda_graphs_unavailable: ['El modo rápido requiere faster-qwen3-tts 0.2.5 en el entorno CUDA opcional.', 'Fast mode requires faster-qwen3-tts 0.2.5 in the optional CUDA runtime.'],
  voice_lab_cuda_graphs_memory: ['El modo rápido requiere al menos 4400 MiB de VRAM libre. También puedes usar CPU.', 'Fast mode requires at least 4400 MiB of free VRAM. You can also use CPU.'],
  voice_lab_package_unavailable: ['El paquete requiere Windows y una GPU NVIDIA compatible con un controlador actualizado.', 'This package requires Windows, a compatible NVIDIA GPU, and a current driver.'],
  voice_lab_package_failed: ['No se pudo preparar la aceleración. Puedes reintentar la descarga.', 'Acceleration setup failed. You can retry the download.'],
  alert_asset_format: ['Usa un archivo MP4, WebM, MP3, WAV u OGG según el campo.', 'Choose an MP4, WebM, MP3, WAV, or OGG file for the matching field.'],
  alert_asset_size: ['El archivo supera el límite de 24 MiB.', 'The file exceeds the 24 MiB limit.'],
  alert_asset_missing: ['El archivo de esta alerta ya no está disponible.', 'This alert’s file is no longer available.'],
  voice_lab_cuda_fallback: ['La síntesis en GPU falló. StreamVox cambió a CPU. Vuelve a reproducir el mensaje.', 'GPU synthesis failed. StreamVox switched to CPU. Play the message again.'],
  voice_lab_device_save: ['El procesador está activo durante esta sesión. No se pudo guardar la selección.', 'The processor is active for this session. The selection could not be saved.'],
  voice_lab_permission: ['Permite el acceso al micrófono en Windows o en el navegador y vuelve a grabar.', 'Allow access to the microphone in Windows or in your browser and record again.'],
  recording_length: ['Graba la frase completa antes de detener la grabación.', 'Record the complete phrase before stopping.'],
  recording_quiet: ['La toma tiene poco audio. Acércate al micrófono y repítela.', 'The recording is too quiet. Move closer to the microphone and try again.'],
  recording_clipped: ['El audio se satura. Baja el nivel del micrófono y repite la toma.', 'The audio is clipping. Lower your microphone level and try again.'],
  piper_runtime: ['Instala el motor Piper desde la guía local.', 'Install the Piper engine using the local guide.'],
  voice_api_endpoint: ['Usa una dirección HTTP local con puerto y ruta /v1.', 'Use a local HTTP address with a port and /v1 path.'],
  voice_api_offline: ['La API de voz no respondió. Comprueba su servidor.', 'The voice API did not respond. Check its server.'],
  voice_api_response: ['La API de voz devolvió una respuesta incompatible.', 'The voice API returned an incompatible response.'],
  voice_api_credentials: ['Comprueba la clave configurada y el acceso al proveedor de voz.', 'Check the configured key and access to the voice provider.'],
  elevenlabs_key: ['ElevenLabs rechazó la clave. Comprueba que siga activa y vuelve a conectarla.', 'ElevenLabs rejected the API key. Check that it is active and reconnect.'],
  elevenlabs_tts_permission: ['ElevenLabs no autorizó la síntesis. Revisa Text to Speech → Access en tu clave.', 'ElevenLabs did not authorize synthesis. Check Text to Speech → Access on your key.'],
  elevenlabs_voice_read: ['ElevenLabs no autorizó el catálogo. Revisa Voices → Read o Write en tu clave.', 'ElevenLabs did not authorize catalog access. Check Voices → Read or Write on your key.'],
  elevenlabs_balance_permission: ['Activa User → Access en tu clave de ElevenLabs para consultar el saldo.', 'Enable User → Access on your ElevenLabs key to check your balance.'],
  elevenlabs_balance_unavailable: ['ElevenLabs no devolvió el saldo. Puedes consultarlo en tu cuenta.', 'ElevenLabs did not return a balance. You can check it in your account.'],
  elevenlabs_credits: ['ElevenLabs indicó que faltan créditos. Revisa el saldo y el límite de tu clave.', 'ElevenLabs reported insufficient credits. Check your balance and the key’s credit limit.'],
  elevenlabs_plan: ['Tu plan de ElevenLabs no permite reproducir esta voz. Prueba otra voz de la lista.', 'Your ElevenLabs plan does not allow this voice. Try another voice from the list.'],
  elevenlabs_voice_unavailable: ['ElevenLabs no dio acceso a esa voz. Actualiza el catálogo o prueba otra.', 'ElevenLabs did not grant access to that voice. Refresh the catalog or try another.'],
  elevenlabs_audio_format: ['ElevenLabs rechazó el formato de audio de la muestra.', 'ElevenLabs rejected the sample audio format.'],
  elevenlabs_model: ['ElevenLabs indicó que el modelo de voz no está disponible.', 'ElevenLabs reported that the speech model is unavailable.'],
  voice_api_limit: ['Quita una voz de API local antes de agregar otra.', 'Remove a local API voice before adding another.'],
  voice_api_quota: ['El proveedor indicó que se alcanzó un límite de uso.', 'The provider reported a usage limit.'],
  character_language: ['Las voces de personaje por API aceptan español e inglés.', 'Character API voices support Spanish and English.'],
  espeak_missing: ['Instala eSpeak NG o configura su ejecutable en el servicio local.', 'Install eSpeak NG or configure its executable in the local service.'],
  azure_samples_only: ['Azure solo reproduce muestras manuales en la salida Escritorio.', 'Azure only plays manual samples through Desktop output.'],
  obs_unavailable: ['Conecta la fuente de navegador en OBS o selecciona Escritorio.', 'Connect the OBS Browser Source or switch to Desktop.'],
  elevenlabs_samples_only: ['Usa una de las frases de muestra de la biblioteca de ElevenLabs.', 'Use one of the sample phrases in the ElevenLabs library.'],
  elevenlabs_live_consent: ['Autoriza ElevenLabs desde la biblioteca antes de leer el chat.', 'Authorize ElevenLabs in the library before reading chat.'],
  elevenlabs_live_budget: ['Presupuesto de ElevenLabs alcanzado. No se enviarán más mensajes con esta autorización.', 'ElevenLabs budget reached. No more messages will be sent with this authorization.'],
  elevenlabs_live_length: ['El mensaje supera el máximo de ElevenLabs.', 'The message exceeds the ElevenLabs length limit.'],
  elevenlabs_live_duplicate: ['Este mensaje ya se envió a ElevenLabs.', 'This message was already sent to ElevenLabs.'],
  obs_voice_required: ['La salida hacia OBS necesita una voz de un motor local compatible.', 'OBS output requires an installed compatible local voice.'],
  obs_playback: ['Activa el audio en la fuente de OBS y vuelve a reproducir.', 'Enable audio in the OBS source and try playing again.'],
  obs_clip_missing: ['El audio para OBS caducó. Vuelve a reproducir el mensaje.', 'The OBS audio expired. Play the message again.'],
  twitch_expired: ['La autorización caducó. Prepara otra conexión.', 'Authorization expired. Prepare a new connection.'],
  twitch_denied: ['La autorización de Twitch se canceló.', 'Twitch authorization was cancelled.'],
  twitch_auth_failed: ['Comprueba el tipo de aplicación y la URL de redirección en Twitch Developers.', 'Check the application type and redirect URL in Twitch Developers.'],
  twitch_channel_missing: ['Twitch no encontró el canal. Revisa el nombre y vuelve a conectar.', 'Twitch could not find the channel. Check its name and reconnect.'],
  twitch_scope: ['Twitch no autorizó la lectura del chat. Vuelve a conectar la cuenta.', 'Twitch did not authorize chat reads. Reconnect your account.'],
  twitch_revoked: ['La sesión de Twitch se revocó. Autoriza otra conexión.', 'The Twitch session was revoked. Authorize a new connection.'],
  twitch_subscription: ['Twitch rechazó la suscripción al chat. Revisa el canal y la autorización.', 'Twitch rejected the chat subscription. Check the channel and authorization.'],
  twitch_network: ['Se perdió la conexión con Twitch. El estudio volverá a intentarlo.', 'The Twitch connection was lost. The studio will retry.'],
  kick_relay_config: ['Configura la dirección y la clave del gateway de Kick.', 'Set the Kick gateway URL and key.'],
  kick_relay_auth: ['Comprueba la clave compartida con el gateway de Kick.', 'Check the key shared with the Kick gateway.'],
  kick_relay_unavailable: ['El gateway de Kick no responde. Comprueba su dirección y disponibilidad.', 'The Kick gateway did not respond. Check its URL and availability.'],
  kick_relay_response: ['El gateway de Kick devolvió una respuesta incompatible.', 'The Kick gateway returned an incompatible response.'],
  kick_session_limit: ['El gateway de Kick alcanzó su límite de conexiones. Cierra una sesión y vuelve a intentarlo.', 'The Kick gateway reached its connection limit. Close a session and try again.'],
  kick_subscription: ['El gateway no pudo comprobar la suscripción en Kick. Revisa el canal, las credenciales y el webhook.', 'The gateway could not check the Kick subscription. Check the channel, credentials, and webhook.'],
  tikfinity_unavailable: ['Abre TikFinity Desktop en esta PC y conecta tu directo. StreamVox volverá a intentarlo.', 'Open TikFinity Desktop on this PC and connect your stream. StreamVox will retry.'],
  no_voice: ['Instala una voz local para este idioma.', 'Install a local voice for this language.'],
  voice_unavailable: ['La voz del dispositivo ya no está disponible.', 'The device voice is no longer available.'],
  muted: ['Desactiva el silencio de emergencia para escuchar.', 'Turn off emergency mute to listen.'],
  player_busy: ['El reproductor está ocupado. Pausa o salta la pista primero.', 'The player is busy. Pause or skip the track first.'],
  model_missing: ['Instala el modelo de esta voz desde la biblioteca.', 'Install the selected voice model from the library.'],
  busy: ['El servicio de voz está ocupado. Vuelve a intentarlo en unos segundos.', 'The voice service is busy. Try again in a few seconds.'],
  download_failed: ['La descarga se interrumpió. Comprueba tu conexión y vuelve a intentarlo.', 'The download was interrupted. Check your connection and try again.'],
  integrity_failed: ['Falló la verificación del modelo. Vuelve a instalarlo.', 'Model verification failed. Reinstall it.'],
};
export const reasonText = (key: string, t: Translate) => t(...(reasons[key] ?? [key, key]));
export const errorText = (key: string, t: Translate) => {
  const providerStatus = /^elevenlabs_http_([45][0-9]{2})$/.exec(key)?.[1];
  if (providerStatus) {
    return t('ElevenLabs rechazó la solicitud (HTTP ', 'ElevenLabs rejected the request (HTTP ') + providerStatus + ').';
  }
  return t(...(issues[key] ?? [
    'No se pudo completar la solicitud de voz. Comprueba el motor y vuelve a intentarlo.',
    'The voice request failed. Check the engine and try again.',
  ]));
};
