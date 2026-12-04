import { useState } from 'react';
import { Save, Trash2 } from 'lucide-react';
import { defaultRules, platforms, roles } from '../../../packages/core/moderation';
import type { Rules } from '../../../packages/core/moderation';
import { platformName, useCopy } from './i18n';
import { useStudio } from './store';
import { PageTitle } from './Shared';

export function Moderation() {
  const t = useCopy();
  const { rules, prefs } = useStudio();
  const patch = <K extends keyof Rules>(key: K, value: Rules[K]) => prefs({ rules: { ...rules, [key]: value } });
  const fields = [
    ['bots', t('Bots bloqueados', 'Blocked bots')], ['muted', t('Usuarios silenciados', 'Muted users')],
    ['allowedUsers', t('Lista blanca de usuarios', 'User allow list')], ['deniedUsers', t('Lista negra de usuarios', 'User deny list')],
    ['words', t('Palabras y expresiones bloqueadas', 'Blocked words and phrases')],
  ] as const;
  const checks = [
    ['commands', t('Omitir comandos que empiezan con ! o /', 'Skip commands starting with ! or /')],
    ['duplicates', t('Bloquear duplicados durante 30 segundos', 'Block duplicates for 30 seconds')],
    ['repeat', t('Bloquear caracteres repetitivos', 'Block repeated characters')],
    ['emoji', t('Omitir emojis', 'Skip emoji')],
    ['mentions', t('Omitir menciones', 'Skip mentions')],
  ] as const;
  const roleNames = { viewer: t('Espectador', 'Viewer'), subscriber: t('Suscriptor', 'Subscriber'), mod: t('Moderador', 'Moderator') };
  const numeric = [
    ['maxLength', t('Límite de caracteres', 'Character limit'), 1, 500],
    ['globalSeconds', t('Pausa global en segundos', 'Global cooldown in seconds'), 0, 120],
    ['userSeconds', t('Pausa por usuario en segundos', 'Per-user cooldown in seconds'), 0, 120],
  ] as const;
  return <>
    <PageTitle title={t('Moderación', 'Moderation')} description={t('Define qué mensajes se leerán y cómo se pronunciarán.', 'Set which messages are spoken and how they are pronounced.')}
      action={<button className="button secondary" onClick={() => prefs({ rules: defaultRules })}>{t('Restaurar filtros', 'Reset filters')}</button>} />
    <div className="prefs-grid">
      <section className="panel editor-panel">
        <h2>{t('Usuarios y expresiones', 'Users and phrases')}</h2>
        <p className="hint">{t('Separa las entradas con comas. Una lista blanca vacía admite cualquier usuario.', 'Use commas to separate entries. An empty allow list admits all users.')}</p>
        {fields.map(([key, label]) => <label key={key}>{label}<input value={rules[key]} maxLength={1200} onChange={event => patch(key, event.target.value)} /></label>)}
        <fieldset><legend>{t('Fuentes simuladas', 'Simulated sources')}</legend>
          {platforms.map(platform => <label key={platform} className="checkbox"><input type="checkbox" checked={rules.platforms.includes(platform)}
            onChange={event => patch('platforms', event.target.checked ? [...rules.platforms, platform] : rules.platforms.filter(item => item !== platform))} />{platformName[platform]}</label>)}
        </fieldset>
        <fieldset><legend>{t('Roles admitidos', 'Allowed roles')}</legend>
          {roles.map(role => <label key={role} className="checkbox"><input type="checkbox" checked={rules.roles.includes(role)}
            onChange={event => patch('roles', event.target.checked ? [...rules.roles, role] : rules.roles.filter(item => item !== role))} />{roleNames[role]}</label>)}
        </fieldset>
      </section>
      <section className="panel editor-panel">
        <h2>{t('Reglas de lectura', 'Reading rules')}</h2>
        {checks.map(([key, label]) => <label className="checkbox" key={key}><input type="checkbox" checked={rules[key]} onChange={event => patch(key, event.target.checked)} />{label}</label>)}
        {numeric.map(([key, label, min, max]) => <label key={key}>{label} · {rules[key]}<input type="range" min={min} max={max} value={rules[key]} onChange={event => patch(key, Number(event.target.value))} /></label>)}
        <label>{t('Enlaces', 'Links')}<select value={rules.url} onChange={event => patch('url', event.target.value as Rules['url'])}>
          <option value="omit">{t('Omitir', 'Skip')}</option><option value="replace">{t('Leer «enlace»', 'Say “link”')}</option><option value="keep">{t('Leer el texto completo', 'Read full text')}</option></select></label>
        <label>{t('Diccionario de pronunciación', 'Pronunciation dictionary')}<textarea value={rules.dictionary} maxLength={1800} rows={3} placeholder="OBS=O Be Ese" onChange={event => patch('dictionary', event.target.value)} />
          <span className="hint">{t('Una entrada por línea, formato palabra=pronunciación.', 'One word=pronunciation entry per line.')}</span></label>
      </section>
    </div>
  </>;
}

export function Settings() {
  const t = useCopy();
  const s = useStudio();
  const [profile, setProfile] = useState('');
  const [active, setActive] = useState('');
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceMessage, setDeviceMessage] = useState('');
  const canSetDevice = typeof AudioContext !== 'undefined' && 'setSinkId' in AudioContext.prototype;
  return <>
    <PageTitle title={t('Ajustes y perfiles', 'Settings and profiles')} description={t('Personaliza el estudio y guarda tus reglas de lectura y tus voces.', 'Customize the studio and save your reading rules and voices.')} />
    <div className="prefs-grid">
      <section className="panel editor-panel"><h2>{t('Cola y salida', 'Queue and output')}</h2>
        <label>{t('Capacidad de la cola', 'Queue capacity')} · {s.limit}<input type="range" min="1" max="50" value={s.limit} onChange={event => s.prefs({ limit: Number(event.target.value) })} /></label>
        <label>{t('Caducidad en segundos', 'Expiry in seconds')} · {s.expiry}<input type="range" min="10" max="180" value={s.expiry} onChange={event => s.prefs({ expiry: Number(event.target.value) })} /></label>
        <label className="checkbox"><input type="checkbox" checked={s.priority} onChange={event => s.prefs({ priority: event.target.checked })} />{t('Dar prioridad a eventos destacados', 'Prioritize highlighted events')}</label>
        <label className="checkbox"><input type="checkbox" checked={s.compact} onChange={event => s.prefs({ compact: event.target.checked })} />{t('Modo compacto', 'Compact mode')}</label>
        {canSetDevice && <><label>{t('Dispositivo de salida de voz', 'Voice output device')}<select value={s.sink} onChange={event => s.prefs({ sink: event.target.value })}>
          <option value="">{t('Predeterminada del sistema', 'System default')}</option>
          {s.sink && !devices.some(device => device.deviceId === s.sink) && <option value={s.sink}>{t('Salida guardada', 'Saved output')}</option>}
          {devices.map(device => <option key={device.deviceId} value={device.deviceId}>{device.label || t('Salida de audio', 'Audio output')}</option>)}</select></label>
          <button className="button secondary" onClick={async () => {
            try {
              const list = (await navigator.mediaDevices.enumerateDevices()).filter(device => device.kind === 'audiooutput' && device.deviceId && device.deviceId !== 'default');
              setDevices(list);
              setDeviceMessage(list.length ? '' : t('Solo está disponible la salida predeterminada.', 'Only the default output is available.'));
            } catch { setDeviceMessage(t('El navegador no pudo enumerar las salidas.', 'The browser could not enumerate outputs.')); }
          }}>{t('Detectar salidas', 'Find outputs')}</button>
          {deviceMessage && <p role="status" className="hint">{deviceMessage}</p>}</>}
      </section>
      <section className="panel editor-panel"><h2>{t('Perfiles locales', 'Local profiles')}</h2>
        <form className="profile-form" onSubmit={event => { event.preventDefault(); s.saveProfile(profile); setActive(profile.trim()); setProfile(''); }}>
          <label>{t('Nombre del perfil', 'Profile name')}<input value={profile} maxLength={40} onChange={event => setProfile(event.target.value)} /></label>
          <button className="button primary" disabled={!profile.trim()}><Save size={17} />{t('Guardar perfil', 'Save profile')}</button>
        </form>
        <ul className="profile-list">{s.profiles.map(item => <li key={item.name}><span>{item.name}</span>
          <button className="button secondary small-button" onClick={() => { s.loadProfile(item.name); setActive(item.name); }}>{t('Aplicar', 'Apply')}</button>
          <button className="icon" aria-label={t('Eliminar ', 'Delete ') + item.name} onClick={() => { s.deleteProfile(item.name); if (active === item.name) setActive(''); }}><Trash2 size={17} /></button></li>)}</ul>
        {active && <p role="status" className="hint">{t('Perfil seleccionado', 'Selected profile')} · {active}</p>}
      </section>
    </div>
  </>;
}
