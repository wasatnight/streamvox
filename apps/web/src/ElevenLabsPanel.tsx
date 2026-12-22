import { useEffect, useState } from 'react';
import { Info, Play, Square } from 'lucide-react';
import { localRequest, postLocal } from '../../../packages/core/local-api';
import { elevenEndpoint as endpoint, elevenLive } from '../../../packages/core/elevenlabs';
import type { ElevenVoice } from '../../../packages/core/elevenlabs';
import type { OutputRoute } from '../../../packages/types';
import { errorText, useCopy } from './i18n';
import { useStudio } from './store';

type CreditBalance = { remaining: number; limit: number };
type Result = { voices: ElevenVoice[]; hasMore: boolean; cursor?: string };
const initial = { language: '', search: '', category: '' };

export function ElevenLabsPanel() {
  const t = useCopy();
  const s = useStudio();
  const [key, setKey] = useState('');
  const [connected, setConnected] = useState<boolean>();
  const configured = connected ?? s.modelStatus?.elevenlabsConfigured;
  const [filters, setFilters] = useState(initial);
  const [query, setQuery] = useState(initial);
  const [rows, setRows] = useState<ElevenVoice[]>([]);
  const [cursor, setCursor] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const [balance, setBalance] = useState<CreditBalance | string | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [creditLimit, setCreditLimit] = useState('300');
  const [maxLength, setMaxLength] = useState('120');
  const [consent, setConsent] = useState(false);
  const sampling = s.track?.voice?.engine === 'elevenlabs' && s.track.sample;
  const live = s.elevenAuthorization;
  const liveVoice = s.elevenVoice;
  const balanceKnown = balance !== null && typeof balance !== 'string';
  const credits = new Intl.NumberFormat(s.language === 'es' ? 'es-MX' : 'en-US');

  useEffect(() => {
    if (!configured || !open || sampling) return;
    const abort = new AbortController();
    setBalance(null);
    void localRequest(endpoint + '/credits', {
      signal: AbortSignal.any([abort.signal, AbortSignal.timeout(8_000)]),
    }).then(response => response.json())
      .then((value: CreditBalance) => {
        if (!abort.signal.aborted) setBalance(value);
      }).catch(reason => {
        if (abort.signal.aborted) return;
        const code = reason instanceof Error ? reason.message : '';
        setBalance(code === 'elevenlabs_balance_permission' || code === 'elevenlabs_key'
          ? code : 'elevenlabs_balance_unavailable');
      });
    return () => abort.abort();
  }, [configured, open, refresh, sampling]);

  async function run(action: () => Promise<void>) {
    setError('');
    setBusy(true);
    try { await action(); }
    catch (reason) {
      setError(errorText(reason instanceof Error ? reason.message : 'request_failed', t));
    } finally { setBusy(false); }
  }

  async function search(value: typeof initial, append = false) {
    const params = new URLSearchParams({ ...value, cursor: append ? cursor : '' });
    const response = await localRequest(endpoint + '/catalog?' + params, { signal: AbortSignal.timeout(35_000) });
    const data: Result = await response.json();
    setRows(previous => {
      const byId = new Map((append ? previous : []).map(voice => [voice.id, voice]));
      for (const voice of data.voices) {
        if (voice.access === 'free') byId.set(voice.id, voice);
      }
      return Array.from(byId.values());
    });
    setCursor(data.hasMore ? data.cursor ?? '' : '');
    setQuery(value);
    setLoaded(true);
  }

  return <details className="panel voice-api-panel" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>{t('ElevenLabs · Chat y muestras', 'ElevenLabs · Chat and previews')}</summary>
    <div className="elevenlabs-credits">
      <Info size={18} aria-hidden="true" />
      <div>
        <strong>{t('Créditos de ElevenLabs', 'ElevenLabs credits')}</strong>
        <p className="hint">{t('Cada clic en Escuchar envía una frase de ejemplo a ElevenLabs y gasta créditos. Buscar voces y consultar el saldo no consume créditos de síntesis.',
          'Each time you select Listen, ElevenLabs receives a sample phrase and uses credits. Searching for voices and checking your balance do not use synthesis credits.')}</p>
        {configured && <div className="elevenlabs-balance">
          <p role="status">{typeof balance === 'string' ? errorText(balance, t) :
            balance ? t('Te quedan ', 'You have ') + credits.format(balance.remaining) +
              t(' de ', ' of ') + credits.format(balance.limit) + t(' créditos del plan', ' plan credits remaining') :
              t('Consultando saldo…', 'Checking balance…')}</p>
          <button type="button" className="button secondary small-button" disabled={sampling || balance === null}
            onClick={() => setRefresh(value => value + 1)}>{t('Actualizar saldo', 'Refresh balance')}</button>
        </div>}
      </div>
    </div>
    <p className="hint">{t('La clave se mantiene solo durante la sesión.', 'The key is kept for this session only.')}</p>
    <p className="hint">{t('Solo voces compatibles con el plan gratuito. La biblioteca de la comunidad requiere un plan de pago para usarla desde StreamVox.',
      'Only voices compatible with the free plan. The community Voice Library requires a paid plan in StreamVox.')}</p>
    <div className="voice-api-columns">
      <form onSubmit={event => {
        event.preventDefault();
        const token = key.trim();
        setKey('');
        void run(async () => {
          await postLocal(endpoint + '/session', { key: token });
          setConnected(true);
          setRows([]);
          setCursor('');
          setLoaded(false);
          await search(filters);
        });
      }}>
        {!configured && <div className="voice-api-fields">
          <label>{t('Clave de API de ElevenLabs', 'ElevenLabs API key')}
            <input type="password" autoComplete="off" maxLength={256} value={key} disabled={busy}
              onChange={event => setKey(event.target.value)} required />
          </label>
          <button className="button secondary" disabled={busy || !s.modelStatus || !key.trim()}>
            {busy ? t('Conectando…', 'Connecting…') : t('Conectar durante esta sesión', 'Connect for this session')}
          </button>
        </div>}
        {configured && <button type="button" className="button secondary" disabled={busy || sampling} onClick={() => void run(async () => {
          await postLocal(endpoint + '/session', { key: '' });
          s.selectElevenVoice(null);
          setConsent(false);
          setConnected(false);
          setBalance(null);
          setRows([]);
          setCursor('');
          setLoaded(false);
        })}>{t('Desconectar ElevenLabs', 'Disconnect ElevenLabs')}</button>}
      </form>
      {configured && <form className="voice-api-fields" onSubmit={event => { event.preventDefault(); void run(() => search(filters)); }}>
        <label>{t('Idioma de ElevenLabs', 'ElevenLabs language')}
          <select value={filters.language} onChange={event => setFilters({ ...filters, language: event.target.value })}>
            <option value="">{t('Todos', 'All')}</option>
            <option value="es">{t('Español', 'Spanish')}</option>
            <option value="en">{t('Inglés', 'English')}</option>
            <option value="pt">{t('Portugués', 'Portuguese')}</option>
            <option value="fr">{t('Francés', 'French')}</option>
            <option value="it">{t('Italiano', 'Italian')}</option>
            <option value="ja">{t('Japonés', 'Japanese')}</option>
          </select>
        </label>
        <label>{t('Estilo', 'Style')}
          <select value={filters.category} onChange={event => setFilters({ ...filters, category: event.target.value })}>
            <option value="">{t('Todos', 'All')}</option>
            <option value="characters_animation">{t('Personajes y animación', 'Characters and animation')}</option>
            <option value="narrative_story">{t('Narración', 'Narration')}</option>
            <option value="conversational">{t('Conversacional', 'Conversational')}</option>
          </select>
        </label>
        <label>{t('Buscar en ElevenLabs', 'Search ElevenLabs')}
          <input value={filters.search} maxLength={100} onChange={event => setFilters({ ...filters, search: event.target.value })} />
        </label>
        <button className="button secondary" disabled={busy}>{t('Buscar voces de ElevenLabs', 'Search ElevenLabs voices')}</button>
      </form>}
    </div>
    {configured && <form className="voice-api-fields elevenlabs-live" onSubmit={event => {
      event.preventDefault();
      if (!liveVoice || !consent || !balanceKnown) return;
      setConsent(false);
      void run(async () => s.authorizeEleven(await elevenLive.enable(liveVoice.id, Number(creditLimit), Number(maxLength))));
    }}>
      <strong>{t('ElevenLabs en directo', 'ElevenLabs live')}</strong>
      <p className="hint">{liveVoice ? t('Voz seleccionada · ', 'Selected voice · ') + liveVoice.name :
        t('Pulsa Usar voz en el catálogo para elegir la voz del chat.', 'Select Use voice in the catalog to choose the chat voice.')}</p>
      <p className="hint">{t('ElevenLabs recibe el texto moderado y, si lo activas, el nombre del espectador. Esto usa créditos. El plan gratuito no autoriza directos monetizados.',
        'ElevenLabs receives moderated text and, if enabled, the viewer’s name. This uses credits. The free plan does not authorize monetized streams.')}</p>
      <label>{t('Límite de créditos por directo', 'Credit limit per stream')}
        <input type="number" min={1} max={100000} step={1} required value={creditLimit} disabled={busy || Boolean(live)}
          onChange={event => setCreditLimit(event.target.value)} />
      </label>
      <label>{t('Máximo de caracteres por mensaje', 'Maximum characters per message')}
        <input type="number" min={1} max={562} step={1} required value={maxLength} disabled={busy || Boolean(live)}
          onChange={event => setMaxLength(event.target.value)} />
      </label>
      <p className="hint">{t('Flash v2.5 estima 0.5 créditos por carácter. StreamVox reserva hasta 1 por carácter, incluido el nombre si se lee.',
        'Flash v2.5 estimates 0.5 credits per character. StreamVox reserves up to 1 per character, including the username if spoken.')}</p>
      <label className="checkbox"><input type="checkbox" checked={s.elevenFallback}
        onChange={event => s.setElevenFallback(event.target.checked)} />
        {t('Usar Piper como respaldo (voz instalada del idioma)', 'Use Piper as fallback (installed voice for the language)')}
      </label>
      {live ? <>
        <p className="hint" role="status">{t('Consumo estimado · ', 'Estimated usage · ') + credits.format(live.estimatedUsed)} {' · '}
          {t('Reservados · ', 'Reserved · ') + credits.format(live.reservedCredits) + '/' + credits.format(live.creditLimit)}</p>
        <button type="button" className="button secondary" disabled={busy} onClick={() => { s.stopEleven(); setConsent(false); }}>
          {t('Finalizar autorización de ElevenLabs', 'End ElevenLabs authorization')}</button>
      </> : <>
        <label className="checkbox"><input type="checkbox" checked={consent} disabled={busy || !liveVoice || !balanceKnown}
          onChange={event => setConsent(event.target.checked)} />
          {t('Autorizo enviar mensajes del chat a ElevenLabs y consumir mis créditos hasta el presupuesto indicado.',
            'I authorize sending chat messages to ElevenLabs and using my credits up to the specified budget.')}</label>
        <button className="button secondary" disabled={busy || !consent || !liveVoice || !balanceKnown}>
          {t('Autorizar ElevenLabs para el chat', 'Authorize ElevenLabs for chat')}</button>
      </>}
      {s.elevenNotice && <p className="library-notice" role="status">{errorText(s.elevenNotice, t)}</p>}
    </form>}
    {configured && <>
      <label className="voice-speaker">{t('Salida de la muestra', 'Sample output')}
        <select value={s.output} disabled={s.state !== 'idle'} onChange={event => s.prefs({ output: event.target.value as OutputRoute })}>
          <option value="desktop">{t('Escritorio', 'Desktop')}</option>
          <option value="obs">OBS</option>
        </select>
      </label>
      {s.output === 'obs' && !s.obs?.attached && <p className="hint">{t('Conecta la fuente de navegador de esta beta en Integraciones → OBS.',
        'Connect this beta’s Browser Source in Integrations → OBS.')}</p>}
    </>}
    {(error || busy) && <p className="library-notice" role="status">{busy ? t('Consultando ElevenLabs…', 'Contacting ElevenLabs…') : error}</p>}
    {loaded && !busy && !error && !rows.length && !cursor && <p className="hint" role="status">{t(
      'ElevenLabs no devolvió voces compatibles con el plan gratuito para esta búsqueda.',
      'ElevenLabs returned no voices compatible with the free plan for this search.')}</p>}
    {rows.length > 0 && <div className="voice-list" aria-label={t('Resultados de ElevenLabs', 'ElevenLabs results')}>
      {rows.map(voice => {
        const playing = sampling && s.track?.voice?.id === voice.id;
        return <div className="voice-row" key={voice.id}>
          <div className="voice-details">
            <h3>{voice.name}</h3><p>{voice.locale} · ElevenLabs · {t('Plan gratuito · usa créditos', 'Free plan · uses credits')}</p>
            <p className="hint">{voice.style && voice.style + ' · '}
              <a href={voice.origin || 'https://elevenlabs.io/vla'} target="_blank" rel="noreferrer">{t('Condiciones de uso', 'Terms of use')}</a></p>
          </div>
          <div className="voice-actions elevenlabs-preview-actions">
            <span className="hint" id={'elevenlabs-cost-' + voice.id}>
              {'≈ ' + credits.format(voice.estimatedCredits) + t(' créditos por muestra', ' credits per preview')}
            </span>
            <button type="button" className="button secondary small-button"
              disabled={!playing && (busy || s.state !== 'idle' || s.muted || (s.output === 'obs' && !s.obs?.attached))}
              aria-label={(playing ? t('Detener ', 'Stop ') : t('Escuchar ', 'Listen to ')) + voice.name}
              aria-describedby={'elevenlabs-cost-' + voice.id}
              onClick={() => playing ? s.skip() : s.preview({
                title: voice.name, text: voice.sampleText, language: voice.language, voice, sample: true,
              })}>{playing ? <Square size={15} /> : <Play size={15} />}
              {playing ? t('Detener', 'Stop') : t('Escuchar', 'Listen')}</button>
            {voice.liveEligible && <button type="button" className="button secondary small-button"
              aria-label={t('Usar voz ', 'Use voice ') + voice.name} aria-pressed={liveVoice?.id === voice.id} disabled={busy}
              onClick={() => { s.selectElevenVoice(voice); setConsent(false); }}>
              {liveVoice?.id === voice.id ? t('Voz elegida', 'Selected voice') : t('Usar voz', 'Use voice')}</button>}
          </div>
        </div>;
      })}
    </div>}
    {cursor && <button type="button" className="button secondary" disabled={busy}
      onClick={() => void run(() => search(query, true))}>{t('Más resultados de ElevenLabs', 'More ElevenLabs results')}</button>}
  </details>;
}

