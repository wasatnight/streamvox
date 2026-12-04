import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { normalizeMatch, routeScopes, voiceKey } from '../../../packages/core/voice-routing';
import type { VoiceScope } from '../../../packages/core/voice-routing';
import type { Voice } from '../../../packages/types';
import { platformName, useCopy } from './i18n';
import { useStudio } from './store';

export function VoiceRouting({ voices }: { voices: Voice[] }) {
  const t = useCopy();
  const { prefs, routes } = useStudio();
  const [scope, setScope] = useState<VoiceScope>('user');
  const [match, setMatch] = useState('');
  const [voiceId, setVoiceId] = useState('');
  const names = { user: t('Usuario', 'User'), event: t('Evento', 'Event'), role: t('Rol', 'Role'), platform: t('Plataforma', 'Platform') };
  const values = {
    event: { chat: t('Mensaje', 'Message'), highlight: t('Destacado', 'Highlighted') },
    role: { viewer: t('Espectador', 'Viewer'), subscriber: t('Suscriptor', 'Subscriber'), mod: t('Moderador', 'Moderator') },
    platform: platformName,
  };
  const voice = voices.find(item => voiceKey(item) === voiceId);
  const normalized = normalizeMatch(match);
  return <section className="panel editor-panel routing-panel" aria-labelledby="routing-title">
    <h2 id="routing-title">{t('Asignaciones de voz', 'Voice assignments')}</h2>
    <p className="hint">{t('La voz debe coincidir con el idioma del mensaje. Se aplica primero la regla de usuario, luego evento, rol o plataforma.', 'The voice must match the message language. User rules run first, followed by event, role, and platform.')}</p>
    {voices.length > 0 && <form className="routing-form" onSubmit={event => {
      event.preventDefault();
      if (!voice || !normalized || routes.length >= 24) return;
      prefs({ routes: [...routes.filter(route => route.scope !== scope || route.match !== normalized || route.language !== voice.language), { scope, match: normalized, language: voice.language, voiceId }] });
      setMatch('');
    }}>
      <label>{t('Tipo de regla', 'Rule type')}<select value={scope} onChange={event => { setScope(event.target.value as VoiceScope); setMatch(''); }}>
        {routeScopes.map(item => <option value={item} key={item}>{names[item]}</option>)}</select></label>
      <label>{names[scope]}{scope === 'user' ?
        <input value={match} maxLength={32} onChange={event => setMatch(event.target.value)} /> :
        <select value={match} onChange={event => setMatch(event.target.value)}><option value="">{t('Seleccionar', 'Select')}</option>
          {Object.entries(values[scope]).map(([key, name]) => <option value={key} key={key}>{name}</option>)}</select>}</label>
      <label>{t('Voz asignada', 'Assigned voice')}<select value={voice ? voiceId : ''} onChange={event => setVoiceId(event.target.value)}>
        <option value="">{t('Seleccionar', 'Select')}</option>
        {voices.map(item => <option key={voiceKey(item)} value={voiceKey(item)}>{item.name} · {item.locale}</option>)}</select></label>
      <button className="button secondary" type="submit" disabled={!voice || !normalized || routes.length >= 24}>{t('Guardar regla', 'Save rule')}</button>
    </form>}
    <ul className="profile-list">{routes.map(route => {
      const key = [route.scope, route.match, route.voiceId].join('/');
      const label = route.scope === 'user' ? route.match : (values[route.scope] as Record<string, string>)[route.match];
      return <li key={key}><span>{names[route.scope]} · {label} · {voices.find(item => voiceKey(item) === route.voiceId)?.name ?? route.voiceId}</span>
        <button className="icon" aria-label={t('Quitar regla de ', 'Remove rule for ') + label} onClick={() => prefs({ routes: routes.filter(item => item !== route) })}><Trash2 size={17} /></button></li>;
    })}</ul>
  </section>;
}
