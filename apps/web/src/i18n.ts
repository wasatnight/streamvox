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
  piper_runtime: ['Instala el motor Piper desde la guía local.', 'Install the Piper engine using the local guide.'],
  voice_api_endpoint: ['Usa una dirección HTTP local con puerto y ruta /v1.', 'Use a local HTTP address with a port and /v1 path.'],
  voice_api_offline: ['La API de voz no respondió. Comprueba su servidor.', 'The voice API did not respond. Check its server.'],
  voice_api_response: ['La API de voz devolvió una respuesta incompatible.', 'The voice API returned an incompatible response.'],
  voice_api_credentials: ['Comprueba la clave configurada y el acceso al proveedor de voz.', 'Check the configured key and access to the voice provider.'],
  voice_api_limit: ['Quita una voz de API local antes de agregar otra.', 'Remove a local API voice before adding another.'],
  voice_api_quota: ['El proveedor indicó que se alcanzó un límite de uso.', 'The provider reported a usage limit.'],
  azure_samples_only: ['Azure solo reproduce muestras manuales en la salida Escritorio.', 'Azure only plays manual samples through Desktop output.'],
  obs_unavailable: ['Conecta la fuente de navegador en OBS o selecciona Escritorio.', 'Connect the OBS Browser Source or switch to Desktop.'],
  obs_kokoro: ['La salida hacia OBS necesita una voz de un motor local compatible.', 'OBS output requires an installed compatible local voice.'],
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
  no_voice: ['Activa Kokoro o instala una voz local para este idioma.', 'Enable Kokoro or install a local voice for this language.'],
  voice_unavailable: ['La voz del dispositivo ya no está disponible.', 'The device voice is no longer available.'],
  muted: ['Desactiva el silencio de emergencia para escuchar.', 'Turn off emergency mute to listen.'],
  player_busy: ['El reproductor está ocupado. Pausa o salta la pista primero.', 'The player is busy. Pause or skip the track first.'],
  model_missing: ['Instala el modelo de esta voz desde la biblioteca.', 'Install the selected voice model from the library.'],
  busy: ['El servicio de voz está ocupado. Vuelve a intentarlo en unos segundos.', 'The voice service is busy. Try again in a few seconds.'],
  download_failed: ['La descarga se interrumpió. Comprueba tu conexión y vuelve a intentarlo.', 'The download was interrupted. Check your connection and try again.'],
  integrity_failed: ['Falló la verificación del modelo. Vuelve a instalarlo.', 'Model verification failed. Reinstall it.'],
};
export const reasonText = (key: string, t: Translate) => t(...(reasons[key] ?? [key, key]));
export const errorText = (key: string, t: Translate) => t(...(issues[key] ?? [
  'No se pudo completar la solicitud de voz. Comprueba el motor y vuelve a intentarlo.',
  'The voice request failed. Check the engine and try again.',
]));
