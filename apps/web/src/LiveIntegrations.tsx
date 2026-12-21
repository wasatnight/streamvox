import { useState } from 'react';
import { ArrowUpRight, AudioLines, ClipboardCopy, MessageSquare, Radio, RefreshCw, Twitch } from 'lucide-react';
import { twitch } from '../../../packages/connectors/twitch';
import { kick } from '../../../packages/connectors/kick';
import { tiktok } from '../../../packages/connectors/tiktok';
import { obs } from '../../../packages/core/obs';
import { supportsObs } from '../../../packages/core/voice-catalog';
import { displayLanguage, errorText, useCopy } from './i18n';
import { chatLanguages, currentVoices, useStudio } from './store';
import { TikTokAlerts } from './TikTokAlerts';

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
        <code>http://localhost:4793/v1/twitch/callback</code>
      </details>
      {(error || connection?.error) && <p role="status" className="form-error">{errorText(error || connection?.error || '', t)}</p>}
    </form>
  </section>;
}

export function KickPanel() {
  const t = useCopy();
  const s = useStudio();
  const connection = s.kick;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const connected = connection?.state === 'connected';
  const active = connected || connection?.state === 'reconnecting';
  const labels = {
    idle: t('Sin conectar', 'Disconnected'), connected: t('Conectado', 'Connected'),
    reconnecting: t('Reconectando…', 'Reconnecting…'), error: t('Conexión interrumpida', 'Connection interrupted'),
  };
  async function toggle() {
    setPending(true);
    setError('');
    try {
      if (active) {
        await kick.disconnect();
        if (connection) useStudio.setState({ kick: { ...connection, state: 'idle', channel: '', error: null } });
      } else {
        const { events: _events, cursor: _cursor, epoch: _epoch, ...next } = await kick.connect(s.kickLanguage);
        useStudio.setState({ kick: next });
      }
    } catch (error) { setError(error instanceof Error ? error.message : 'request_failed'); }
    finally { setPending(false); }
  }

  return <section className="panel live-panel" aria-labelledby="kick-title">
    <header><span className="track-icon"><MessageSquare size={23} /></span><div><h2 id="kick-title">Kick</h2>
      <p>{connection?.channel ? '#' + connection.channel : t('Recibe mensajes del chat de Kick.', 'Receive Kick chat messages.')}</p></div>
      <span className={'status-badge ' + (connected ? 'on' : '')} role="status"><span className="status-dot" />
        {pending ? t('Un momento…', 'Working…') : connection?.configured ? labels[connection.state] : t('Falta configurar el gateway', 'Gateway setup required')}
      </span></header>
    <div className="live-fields kick-fields">
      <label>{t('Idioma de Kick', 'Kick chat language')}
        <select value={s.kickLanguage} onChange={event => s.prefs({ kickLanguage: event.target.value })} disabled={active || pending}>
          {chatLanguages(s, s.kickLanguage).map(code => <option key={code} value={code}>{displayLanguage(code, s.language)}</option>)}
        </select></label>
      <div className="live-actions">
        <button type="button" className={'button ' + (active ? 'secondary' : 'primary')} disabled={pending || !connection?.configured} onClick={() => void toggle()}>
          {active ? t('Desconectar Kick', 'Disconnect Kick') : t('Conectar Kick', 'Connect Kick')}
        </button>
      </div>
      <details className="live-help"><summary>{t('Configurar el gateway de Kick', 'Set up the Kick gateway')}</summary>
        <p>{t('Activa los webhooks en Kick Developers. Configura estas variables en el entorno del servicio local de StreamVox.',
          'Enable webhooks in Kick Developers. Set these variables in the StreamVox service environment.')}</p>
        <code>STREAMVOX_KICK_RELAY_URL</code>
        <code>STREAMVOX_KICK_RELAY_KEY</code>
        <a href="https://github.com/KickEngineering/KickDevDocs/blob/main/events/introduction.md" target="_blank" rel="noreferrer">
          {t('Guía oficial de webhooks de Kick', 'Official Kick webhook guide')}
        </a>
      </details>
      {(error || connection?.error) && <p role="status" className="form-error">{errorText(error || connection?.error || '', t)}</p>}
    </div>
  </section>;
}

export function TikTokPanel() {
  const t = useCopy();
  const s = useStudio();
  const connection = s.tiktok;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const active = Boolean(connection && connection.state !== 'idle');
  const connected = connection?.state === 'connected';
  const labels = {
    idle: t('Sin conectar', 'Disconnected'), connecting: t('Buscando TikFinity…', 'Looking for TikFinity…'),
    connected: t('Conectado a TikFinity', 'Connected to TikFinity'),
    reconnecting: t('Esperando TikFinity', 'Waiting for TikFinity'),
  };
  async function toggle() {
    setPending(true);
    setError('');
    try {
      if (active) {
        await tiktok.disconnect();
        useStudio.setState({ tiktok: { state: 'idle', error: null } });
      } else {
        const { state, error } = await tiktok.connect(s.tiktokLanguage);
        useStudio.setState({ tiktok: { state, error } });
      }
    } catch (error) { setError(error instanceof Error ? error.message : 'request_failed'); }
    finally { setPending(false); }
  }
  return <section className="panel live-panel" aria-labelledby="tiktok-title">
    <header><span className="track-icon"><MessageSquare size={23} /></span><div><h2 id="tiktok-title">TikTok LIVE</h2>
      <p>{t('Recibe comentarios desde TikFinity en esta PC.', 'Receive comments from TikFinity on this PC.')}</p></div>
      <span className={'status-badge ' + (connected ? 'on' : '')} role="status"><span className="status-dot" />
        {s.tiktokExperimental ? (connection ? labels[connection.state] : t('Comprobando servicio local…', 'Checking local service…')) : t('Modo experimental desactivado', 'Experimental mode off')}
      </span></header>
    <div className="live-fields">
      <label className="checkbox experimental-toggle"><input type="checkbox" checked={s.tiktokExperimental} disabled={active || pending}
        onChange={event => { s.prefs({ tiktokExperimental: event.target.checked }); setError(''); }} />
        {t('Habilitar TikTok LIVE experimental', 'Enable experimental TikTok LIVE')}</label>
      {s.tiktokExperimental && <>
        <label>{t('Idioma de TikTok LIVE', 'TikTok LIVE chat language')}
          <select value={s.tiktokLanguage} onChange={event => s.prefs({ tiktokLanguage: event.target.value })} disabled={active || pending}>
            {chatLanguages(s, s.tiktokLanguage).map(code => <option key={code} value={code}>{displayLanguage(code, s.language)}</option>)}
          </select></label>
        <div className="live-actions"><button type="button" className={'button ' + (active ? 'secondary' : 'primary')} disabled={pending || !connection} onClick={() => void toggle()}>
          {active ? t('Desconectar TikTok LIVE', 'Disconnect TikTok LIVE') : t('Conectar a TikFinity', 'Connect to TikFinity')}
        </button></div>
      </>}
      <details className="live-help"><summary>{t('Preparar TikFinity', 'Set up TikFinity')}</summary>
        <p>{t('Abre TikFinity Desktop en esta PC, configura tu cuenta allí y conecta tu directo. Después vuelve a StreamVox y pulsa Conectar a TikFinity.',
          'Open TikFinity Desktop on this PC, set up your account there, and connect your stream. Then return to StreamVox and select Connect to TikFinity.')}</p>
        <a href="https://tikfinity.zerody.one/" target="_blank" rel="noreferrer">{t('Abrir TikFinity', 'Open TikFinity')}</a>
      </details>
      <TikTokAlerts />
      {(error || connection?.error) && <p role="status" className="form-error">{errorText(error || connection?.error || '', t)}</p>}
    </div>
  </section>;
}

export function ObsPanel() {
  const t = useCopy();
  const s = useStudio();
  const { obs: connection, output, prefs, state } = s;
  const hasVoice = currentVoices(s).some(voice => voice.installed && supportsObs(voice));
  const [link, setLink] = useState('');
  const [sourceFormat, setSourceFormat] = useState<'horizontal' | 'vertical' | 'audio'>('horizontal');
  const [message, setMessage] = useState('');
  const sourceURL = sourceFormat === 'vertical' ? link.replace('/obs#', '/obs?layout=vertical#')
    : sourceFormat === 'audio' ? link.replace('/obs#', '/obs?mode=audio#')
    : link;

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
          <label>{t('Formato de la fuente', 'Source format')}
            <select value={sourceFormat} onChange={event => {
              const format = event.target.value;
              setSourceFormat(format === 'vertical' || format === 'audio' ? format : 'horizontal');
              setMessage('');
            }}>
              <option value="horizontal">{t('Horizontal (16:9)', 'Landscape (16:9)')}</option>
              <option value="vertical">{t('Vertical para TikTok (9:16)', 'Portrait for TikTok (9:16)')}</option>
              <option value="audio">{t('Solo audio', 'Audio only')}</option>
            </select>
          </label>
          {sourceFormat === 'vertical' && <p className="hint">{t(
            'Copia esta URL en tu fuente de navegador y pon Ancho 1080 y Alto 1920 en OBS. No cambia el lienzo ni renueva la URL.',
            'Copy this URL into your browser source and set Width to 1080 and Height to 1920 in OBS. This does not change the canvas or rotate the URL.',
          )}</p>}
          <label>{t('URL privada de fuente de navegador', 'Private browser source URL')}
            <span className="copy-field"><input readOnly value={sourceURL} onFocus={event => event.target.select()} />
              <button className="icon" type="button" title={t('Copiar URL', 'Copy URL')} aria-label={t('Copiar URL', 'Copy URL')} onClick={async () => {
                try { await navigator.clipboard.writeText(sourceURL); setMessage(t('URL copiada', 'URL copied')); }
                catch { setMessage(t('Selecciona el campo y copia la URL.', 'Select the field and copy the URL.')); }
              }}><ClipboardCopy size={19} /></button></span>
          </label>
        </>}
        <p className="hint"><AudioLines size={15} /> {t('En OBS, agrega una Fuente de navegador con la URL. Para usar su mezclador, activa «Controlar audio mediante OBS». Para cambiar la ruta, detén la locución actual.', 'In OBS, add a Browser Source with this URL. Enable “Control audio via OBS” to use its mixer. Stop the current utterance to change routes.')}</p>
        {message && <p role="status">{message}</p>}
      </div>
    </div>
  </section>;
}
