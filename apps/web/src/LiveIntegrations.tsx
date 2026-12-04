import { useState } from 'react';
import { ArrowUpRight, AudioLines, ClipboardCopy, Radio, RefreshCw, Twitch } from 'lucide-react';
import { twitch } from '../../../packages/connectors/twitch';
import { obs } from '../../../packages/core/obs';
import { supportsObs } from '../../../packages/core/voice-catalog';
import { displayLanguage, errorText, useCopy } from './i18n';
import { chatLanguages, currentVoices, useStudio } from './store';

export function TwitchPanel() {
  const t = useCopy();
  const s = useStudio();
  const { twitch: connection, twitchClientId, twitchChannel, twitchLanguage, prefs } = s;
  const [authorizing, setAuthorizing] = useState(false);
  const [authURL, setAuthURL] = useState('');
  const [error, setError] = useState('');
  const state = connection?.state;
  const authorizationLink = authURL || connection?.authorizationUrl;
  const waiting = state === 'authorizing' || state === 'connecting' || state === 'reconnecting';
  const linked = state === 'connected';
  const stateLabels = {
    idle: t('Sin conectar', 'Disconnected'), authorizing: t('Esperando autorización', 'Awaiting authorization'),
    connecting: t('Conectando chat', 'Connecting to chat'), connected: t('Conectado', 'Connected'),
    reconnecting: t('Reconectando…', 'Reconnecting…'), error: t('Conexión interrumpida', 'Connection interrupted'),
  };
  return <section className="panel live-panel" aria-labelledby="twitch-title">
    <header><span className="track-icon"><Twitch size={23} /></span><div><h2 id="twitch-title">Twitch</h2>
      <p>{linked && connection ? '@' + connection.account + ' · #' + connection.channel : t('Recibe el chat de tu canal por EventSub.', 'Receive your channel chat via EventSub.')}</p></div>
      <span className={'status-badge ' + (linked ? 'on' : '')} role="status"><span className="status-dot" />
        {state ? stateLabels[state] : t('Servicio local sin conexión', 'Local service offline')}</span></header>
    <form className="live-fields" onSubmit={async event => {
      event.preventDefault();
      setAuthorizing(true);
      setError('');
      try {
        const result = await twitch.authorize({ clientId: twitchClientId.trim(), channel: twitchChannel.trim(), language: twitchLanguage });
        setAuthURL(result.url);
      } catch (error) { setError(error instanceof Error ? error.message : 'request_failed'); }
      finally { setAuthorizing(false); }
    }}>
      <label>{t('ID de cliente de Twitch', 'Twitch client ID')}
        <input value={twitchClientId} maxLength={64} required autoComplete="off" spellCheck={false} pattern="[A-Za-z0-9]{20,64}"
          onChange={event => { prefs({ twitchClientId: event.target.value }); setAuthURL(''); }} disabled={linked || waiting} /></label>
      <label>{t('Canal (opcional)', 'Channel (optional)')}
        <input value={twitchChannel} maxLength={25} pattern="[A-Za-z0-9_]{0,25}"
          placeholder={t('Tu propio canal', 'Your own channel')}
          onChange={event => prefs({ twitchChannel: event.target.value })} disabled={linked || waiting} /></label>
      <label>{t('Idioma del chat', 'Chat language')}
        <select value={twitchLanguage} onChange={event => prefs({ twitchLanguage: event.target.value })} disabled={linked || waiting}>
          {chatLanguages(s, twitchLanguage).map(code => <option key={code} value={code}>{displayLanguage(code, s.language)}</option>)}
        </select></label>
      <div className="live-actions">
        {linked || waiting ?
          <button type="button" className="button secondary" onClick={async () => {
            setError('');
            try { await twitch.disconnect(); setAuthURL(''); }
            catch (error) { setError(error instanceof Error ? error.message : 'request_failed'); }
          }}>{linked ? t('Desconectar', 'Disconnect') : t('Cancelar conexión', 'Cancel connection')}</button> :
          <button type="submit" className="button primary" disabled={!connection || authorizing}>
            {t('Preparar conexión', 'Prepare connection')}<ArrowUpRight size={17} />
          </button>}
        {authorizationLink && (!state || state === 'idle' || state === 'authorizing') &&
          <a className="button primary" href={authorizationLink} target="_blank" rel="noopener noreferrer">{t('Autorizar en Twitch', 'Authorize on Twitch')}<ArrowUpRight size={17} /></a>}
      </div>
      <details className="live-help"><summary>{t('Configurar la aplicación de Twitch', 'Configure your Twitch application')}</summary>
        <p>{t('En Twitch Developers, registra una aplicación de tipo público con esta URL de redirección y pega su ID de cliente.', 'In Twitch Developers, register a public application with this redirect URL and paste the client ID.')}</p>
        <code>http://localhost:4783/v1/twitch/callback</code>
      </details>
      {(error || connection?.error) && <p role="status" className="form-error">{errorText(error || connection?.error || '', t)}</p>}
    </form>
  </section>;
}

export function ObsPanel() {
  const t = useCopy();
  const s = useStudio();
  const { obs: connection, output, prefs, state } = s;
  const hasVoice = currentVoices(s).some(voice => voice.installed && supportsObs(voice));
  const [link, setLink] = useState('');
  const [audioOnly, setAudioOnly] = useState(false);
  const [message, setMessage] = useState('');
  const sourceURL = link && (audioOnly ? link.replace('/obs#', '/obs?mode=audio#') : link);

  async function createLink(rotate = false) {
    setMessage('');
    try { setLink((await obs.link(rotate)).url); }
    catch (error) { setMessage(errorText(error instanceof Error ? error.message : 'request_failed', t)); }
  }

  return <section className="panel live-panel" aria-labelledby="obs-title">
    <header><span className="track-icon"><Radio size={23} /></span><div><h2 id="obs-title">OBS</h2>
      <p>{t('Muestra el mensaje que está sonando y elige dónde se reproduce.', 'Show the active message and choose where the voice plays.')}</p></div>
      <span className={'status-badge ' + (connection?.attached ? 'on' : '')} role="status"><span className="status-dot" />
        {connection?.attached ? t('Fuente conectada', 'Source connected') : t('Esperando fuente', 'Waiting for source')}</span></header>
    <div className="live-fields">
      <fieldset className="output-routes" disabled={state !== 'idle'}>
        <legend>{t('Salida de audio de StreamVox', 'StreamVox audio output')}</legend>
        <label className="checkbox"><input type="radio" name="audio-route" checked={output === 'desktop'} onChange={() => prefs({ output: 'desktop' })} />
          <span>{t('Escritorio', 'Desktop')}<small>{t('El sistema reproduce la voz. OBS muestra el mensaje.', 'System audio plays the voice. OBS shows the message.')}</small></span></label>
        <label className="checkbox"><input type="radio" name="audio-route" checked={output === 'obs'} disabled={!hasVoice || !connection?.attached}
          onChange={() => prefs({ output: 'obs' })} />
          <span>OBS<small>{t('El motor local envía la voz a la fuente de navegador.', 'The local engine sends the voice to the browser source.')}</small></span></label>
      </fieldset>
      <div className="obs-link">
        <div className="live-actions">
          {!link && <button className="button secondary" type="button" disabled={!connection} onClick={() => void createLink()}>
            {connection?.enabled ? t('Mostrar URL de fuente', 'Show source URL') : t('Crear URL de fuente', 'Create source URL')}</button>}
          {link && <button className="button secondary" type="button" disabled={state !== 'idle'} onClick={() => void createLink(true)}><RefreshCw size={16} />
            {t('Renovar URL', 'Rotate URL')}</button>}
        </div>
        {sourceURL && <>
          <label>{t('URL privada de fuente de navegador', 'Private browser source URL')}
            <span className="copy-field"><input readOnly value={sourceURL} onFocus={event => event.target.select()} />
              <button className="icon" type="button" title={t('Copiar URL', 'Copy URL')} aria-label={t('Copiar URL', 'Copy URL')} onClick={async () => {
                try { await navigator.clipboard.writeText(sourceURL); setMessage(t('URL copiada', 'URL copied')); }
                catch { setMessage(t('Selecciona el campo y copia la URL.', 'Select the field and copy the URL.')); }
              }}><ClipboardCopy size={19} /></button></span>
          </label>
          <label className="checkbox"><input type="checkbox" checked={audioOnly} onChange={event => setAudioOnly(event.target.checked)} />
            {t('URL para modo solo audio', 'URL for audio-only mode')}</label>
        </>}
        <p className="hint"><AudioLines size={15} /> {t('En OBS, agrega una Fuente de navegador con la URL. Para usar su mezclador, activa «Controlar audio mediante OBS». Para cambiar la ruta, detén la locución actual.', 'In OBS, add a Browser Source with this URL. Enable “Control audio via OBS” to use its mixer. Stop the current utterance to change routes.')}</p>
        {message && <p role="status">{message}</p>}
      </div>
    </div>
  </section>;
}
