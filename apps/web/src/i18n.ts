import type { Language } from '../../../packages/types';
import { useStudio } from './store';
export type Translate = (es: string, en: string) => string;
export function useCopy(): Translate {
  const language = useStudio(state => state.language);
  return (es, en) => language === 'en' ? en : es;
}
export const sample = (language: Language) => language === 'es' ?
  'Tu comunidad nunca había sonado así.' : 'Your community has never sounded like this.';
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
  obs_unavailable: ['Conecta la fuente de navegador en OBS o selecciona Escritorio.', 'Connect the OBS Browser Source or switch to Desktop.'],
  obs_kokoro: ['La salida hacia OBS necesita una voz Kokoro instalada.', 'OBS output requires an installed Kokoro voice.'],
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
  no_voice: ['Activa Kokoro o instala una voz local para este idioma.', 'Enable Kokoro or install a local voice for this language.'],
  voice_unavailable: ['La voz del dispositivo ya no está disponible.', 'The device voice is no longer available.'],
  muted: ['Desactiva el silencio de emergencia para escuchar.', 'Turn off emergency mute to listen.'],
  player_busy: ['El reproductor está ocupado. Pausa o salta la pista primero.', 'The player is busy. Pause or skip the track first.'],
  model_missing: ['Instala el modelo Kokoro desde la biblioteca.', 'Install Kokoro from the library.'],
  busy: ['Kokoro está ocupado. Intenta de nuevo en unos segundos.', 'Kokoro is busy. Try again in a few seconds.'],
  download_failed: ['La descarga se interrumpió. Comprueba tu conexión y vuelve a intentarlo.', 'The download was interrupted. Check your connection and try again.'],
  integrity_failed: ['Falló la verificación del modelo. Vuelve a instalarlo.', 'Model verification failed. Reinstall it.'],
};
export const reasonText = (key: string, t: Translate) => t(...(reasons[key] ?? [key, key]));
export const errorText = (key: string, t: Translate) => t(...(issues[key] ?? [
  'No se pudo completar la solicitud de voz. Comprueba el motor y vuelve a intentarlo.',
  'The voice request failed. Check the engine and try again.',
]));
