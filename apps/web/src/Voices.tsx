import { useState } from 'react';
import { AudioLines, Download, ExternalLink, Headphones, Heart, Mic, Play, Search, Shuffle, Smile, Square, Trash2 } from 'lucide-react';
import { model } from '../../../packages/core/engines';
import { canUseInChat, engineName, voiceCatalog } from '../../../packages/core/voice-catalog';
import type { Voice } from '../../../packages/types';
import { VoiceRouting } from './VoiceRouting';
import { displayLanguage, errorText, sample, useCopy } from './i18n';
import { currentVoices, keyFor, refreshVoiceCatalog, useStudio } from './store';
import { PageTitle } from './Shared';
import { VoiceApisPanel } from './VoiceApisPanel';

export function useVoices() {
  return currentVoices(useStudio());
}

const pageSize = 24;
const fileSize = (bytes: number) => (bytes / 1_000_000).toFixed(1) + ' MB';

export function Library() {
  const t = useCopy();
  const voices = useVoices();
  const s = useStudio();
  const [term, setTerm] = useState('');
  const [language, setLanguage] = useState('');
  const [engine, setEngine] = useState('');
  const [favorite, setFavorite] = useState(false);
  const [visible, setVisible] = useState(pageSize);
  const languages = [...new Set(voices.map(voice => voice.language))].sort((a, b) =>
    displayLanguage(a, s.language).localeCompare(displayLanguage(b, s.language), s.language));
  const filtered = voices.filter(voice => (!language || voice.language === language) && (!engine || (engine === 'character' ? voice.character : voice.engine === engine)) &&
    (!favorite || s.favorites.includes(keyFor(voice))) &&
    [voice.name, voice.locale, voice.provider, engineName[voice.engine], displayLanguage(voice.language, s.language)].join(' ').toLowerCase().includes(term.trim().toLowerCase()))
    .sort((a, b) => Number(b.language === s.language) - Number(a.language === s.language) || Number(b.installed) - Number(a.installed));
  function showEngine(id: string) { setEngine(id); setLanguage(''); setFavorite(false); setTerm(''); setVisible(pageSize); }
  return <>
    <PageTitle title={t('Biblioteca de voces', 'Voice library')} description={t('Escuchar reproduce una muestra. Usar voz cambia la voz del chat para el idioma indicado.', 'Listen plays a sample. Use voice changes the chat voice for the listed language.')} />
    <div className="library-voice-actions">
      <a className="button primary" href="#studio/voice-lab"><Mic size={18} />{t('Graba tu propia voz', 'Record your own voice')}</a>
      <button type="button" className="button secondary" aria-pressed={engine === 'character'}
        onClick={() => showEngine(engine === 'character' ? '' : 'character')}><Smile size={18} />{t('Voces de personaje', 'Character voices')}</button>
      <button type="button" className="button secondary" aria-pressed={s.voiceMode === 'shuffle'}
        onClick={() => s.prefs({ voiceMode: s.voiceMode === 'shuffle' ? 'fixed' : 'shuffle' })}>
        <Shuffle size={18} />{t('Voces aleatorias', 'Shuffle voices')}
      </button>
      <span className="hint" role="status">{s.voiceMode === 'shuffle'
        ? t('El chat alterna las voces compatibles con el idioma y la salida.', 'Chat rotates voices compatible with its language and output.')
        : t('El chat usa la voz seleccionada para cada idioma.', 'Chat uses the selected voice for each language.')}</span>
    </div>
    <ModelPanel />
    <VoiceApisPanel showAzure={() => showEngine('azure')} showCharacters={() => showEngine('character')} />
    <div className="filters">
      <label className="search"><Search size={18} /><input value={term} onChange={event => { setTerm(event.target.value); setVisible(pageSize); }} placeholder={t('Buscar una voz', 'Find a voice')} aria-label={t('Buscar una voz', 'Find a voice')} /></label>
      <select value={language} onChange={event => { setLanguage(event.target.value); setVisible(pageSize); }} aria-label={t('Filtrar idioma', 'Filter by language')}>
        <option value="">{t('Todos los idiomas', 'All languages')}</option>
        {languages.map(code => <option key={code} value={code}>{displayLanguage(code, s.language)}</option>)}
      </select>
      <select value={engine} onChange={event => { setEngine(event.target.value); setVisible(pageSize); }} aria-label={t('Filtrar motor', 'Filter by engine')}>
        <option value="">{t('Todos los motores', 'All engines')}</option>
        {Object.entries(engineName).map(([id, label]) => <option key={id} value={id}>{id === 'character' ? t('Personajes', 'Characters') : label}</option>)}
      </select>
      <button className="button secondary" aria-pressed={favorite} onClick={() => { setFavorite(!favorite); setVisible(pageSize); }}><Heart size={16} />{t('Favoritas', 'Favorites')}</button>
    </div>
    {s.muted && <p className="hint library-notice" role="status">{t('Desactiva el silencio de emergencia para escuchar muestras.', 'Turn off emergency mute to hear samples.')}</p>}
    {engine === 'piper' && !s.modelStatus?.piperAvailable && <p className="hint library-notice">{t('Piper requiere el motor opcional de Python. Consulta la guía de voces.', 'Piper requires the optional Python engine. See the voice setup guide.')}</p>}
    {engine === 'azure' && <p className="hint library-notice">{t('Cada muestra envía una frase de ejemplo a Microsoft y puede generar consumo. El audio es sintético.', 'Each sample sends an example phrase to Microsoft and may incur usage. The audio is synthetic.')}</p>}
    <p className="hint library-notice">{filtered.length} {t('resultados', 'results')}</p>
    <section className="panel voice-list" aria-label={t('Resultados de voces', 'Voice results')}>
      {filtered.length ? filtered.slice(0, visible).map(voice => <VoiceRow voice={voice} key={keyFor(voice)} />) : <div className="empty"><Headphones size={28} /><strong>{t('No hay voces con estos filtros', 'No voices match these filters')}</strong></div>}
    </section>
    {visible < filtered.length && <button className="button secondary library-notice" onClick={() => setVisible(visible + pageSize)}>{t('Mostrar más voces', 'Show more voices')}</button>}
    <p className="hint library-notice">{t('Web Speech muestra las voces locales que ofrece tu navegador.', 'Web Speech lists the local voices made available by your browser.')}</p>
  </>;
}

function VoiceRow({ voice }: { voice: Voice }) {
  const t = useCopy();
  const s = useStudio();
  const [speaker, setSpeaker] = useState<number>();
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const base = keyFor(voice);
  const savedSpeaker = s.voiceIds[voice.language]?.startsWith(base + '#') ? Number(s.voiceIds[voice.language].split('#')[1]) : 0;
  const selectedVoice = { ...voice, speaker: speaker ?? savedSpeaker };
  const id = keyFor(selectedVoice);
  const isPiper = voice.engine === 'piper';
  const quality = { high: t('alta', 'high'), medium: t('media', 'medium'),
    low: t('baja', 'low'), x_low: t('muy baja', 'very low') };
  const variant = isPiper && voice.quality ? quality[voice.quality as keyof typeof quality] ?? voice.quality : '';
  const cloud = voice.engine === 'azure';
  const job = s.modelStatus?.piperJob;
  const busy = job?.downloading && job.id === voice.id;
  const saved = s.favorites.includes(base);
  const selected = s.voiceIds[voice.language] === id;
  const sampling = Boolean(s.track?.voice && s.track.sample && keyFor(s.track.voice) === id);
  const act = async (remove: boolean) => {
    if (voice.engine === 'personal' && !window.confirm(t('¿Eliminar esta voz y sus grabaciones de esta PC?', 'Delete this voice and its recordings from this PC?'))) return;
    setError('');
    setPending(true);
    try {
      if (voice.engine === 'personal') await voiceCatalog.removePersonal(voice.id);
      else if (voice.engine === 'api-local') await voiceCatalog.removeLocal(voice.id);
      else if (remove) await voiceCatalog.removePiper(voice.id);
      else await voiceCatalog.installPiper(voice.id);
      s.setModel(await model.status());
      await refreshVoiceCatalog();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'request_failed');
    } finally { setPending(false); }
  };
  const action = sampling ? t('Detener muestra', 'Stop sample') : cloud ? t('Escuchar en Azure', 'Listen via Azure') : t('Escuchar', 'Listen');
  return <article className="voice-row">
    <span className="track-icon"><AudioLines size={22} /></span>
    <div className="voice-details"><h3>{voice.name}</h3><p>{voice.locale} · {voice.provider ?? engineName[voice.engine]}{variant && ' · ' + variant} · {voice.installed ? (voice.previewOnly ? t('Solo muestras', 'Previews only') : t('Disponible', 'Available')) :
      isPiper ? fileSize(voice.bytes ?? 0) : voice.provider === 'eSpeak NG' ? t('Requiere eSpeak NG', 'Requires eSpeak NG') : t('Requiere modelo', 'Model required')}</p>
      <details><summary>{t('Detalles de la voz', 'Voice details')}</summary>
        <p>{voice.license ?? t('Licencia según proveedor', 'Provider license')} · {voice.commercial === 'per-license' ? t('Uso comercial según la licencia', 'Commercial use subject to license') : t('Uso comercial sin verificar', 'Commercial use unverified')}</p>
        {voice.origin.startsWith('https://') && <a className="text-link" href={voice.origin} target="_blank" rel="noreferrer">{t('Origen y licencia', 'Source and license')}<ExternalLink size={13} /></a>}
        {voice.installed && isPiper && (voice.speakerCount ?? 0) > 1 && <label className="voice-speaker">{t('Locutor', 'Speaker')}
          <select value={selectedVoice.speaker} disabled={sampling} onChange={event => setSpeaker(Number(event.target.value))}>
            {Array.from({ length: voice.speakerCount ?? 0 }, (_, index) => <option key={index} value={index}>{voice.speakers?.[index] ?? (index + 1)}</option>)}
          </select></label>}
      {((voice.installed && (isPiper || voice.engine === 'api-local')) || voice.engine === 'personal') && <button className="button secondary small-button" type="button"
          disabled={pending || s.state !== 'idle'} onClick={() => void act(true)}><Trash2 size={15} />{t('Quitar voz', 'Remove voice')}</button>}
      </details>
      {(error || (job?.id === voice.id && job.error)) && <p role="status">{errorText(error || job?.error || '', t)}</p>}
      {cloud && s.output === 'obs' && <p className="hint">{t('Selecciona Escritorio para probar Azure.', 'Select Desktop to try Azure.')}</p>}
    </div>
    <div className="voice-actions">
      <button className="icon" aria-label={t('Favorita ', 'Favorite ') + voice.name} aria-pressed={saved} onClick={() => s.prefs({ favorites: saved ? s.favorites.filter(item => item !== base) : [...s.favorites, base] })}><Heart size={18} fill={saved ? 'currentColor' : 'none'} /></button>
      {isPiper && !voice.installed ? busy ?
        <progress aria-label={t('Descargando ', 'Downloading ') + voice.name} value={job.received} max={job.total} /> :
        <button className="button secondary small-button" disabled={pending || job?.downloading || !s.modelStatus?.piperAvailable}
          onClick={() => void act(false)}><Download size={15} />{t('Instalar voz', 'Install voice')}</button> :
        <button className="button secondary small-button" disabled={!sampling && (!voice.installed || s.state !== 'idle' || s.muted || (cloud && s.output === 'obs'))}
          aria-label={sampling || cloud ? action + ' · ' + voice.name : t('Escuchar ', 'Listen to ') + voice.name}
          onClick={() => sampling ? s.skip() : s.preview({ title: voice.name, text: sample(voice.language), language: voice.language, voice: selectedVoice, sample: true })}>
          {sampling ? <Square size={15} /> : <Play size={15} />}{action}
        </button>}
      {canUseInChat(voice) && (!isPiper || voice.installed) && <button className="button secondary small-button" disabled={!voice.installed} aria-pressed={selected}
        onClick={() => s.prefs({ voiceMode: 'fixed', voiceIds: {
          ...s.voiceIds, [voice.language]: selected && s.voiceMode === 'fixed' ? '' : id,
        } })}>
        {selected ? t('Predeterminada', 'Default') + ' · ' + voice.language.toUpperCase() : t('Usar voz', 'Use voice')}
      </button>}
      {sampling && <small className="voice-sample-status" role="status">{s.state === 'loading' ? t('Preparando muestra…', 'Preparing sample…') :
        s.state === 'paused' ? t('Muestra en pausa', 'Sample paused') : t('Reproduciendo muestra', 'Playing sample')}</small>}
    </div>
  </article>;
}

function ModelPanel() {
  const t = useCopy();
  const { modelStatus: status, setModel, engineId } = useStudio();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const run = async (action: () => Promise<void>) => {
    setPending(true);
    setError('');
    try {
      await action();
      setModel(await model.status());
      await refreshVoiceCatalog();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'request_failed');
    } finally { setPending(false); }
  };
  const transfer = status?.downloading ? status : status?.fast?.downloading ? status.fast : null;
  return <section className="panel model-panel" aria-labelledby="model-title">
    <div className="model-info"><span className="track-icon"><AudioLines size={23} /></span><div><h2 id="model-title">Kokoro 82M</h2>
      <p>{status?.fast?.installed ? t('FP32 · modo rápido en CPU', 'FP32 · fast CPU mode') : t('INT8 · síntesis local en CPU', 'INT8 · local CPU synthesis')}</p>
      <small>{!status ? t('Inicia el servicio de voz local para administrar el modelo.', 'Start the local voice service to manage the model.') :
        transfer ? t('Descargando y verificando…', 'Downloading and verifying…') :
        status.installed ? t('Modelo disponible', 'Model available') : t('Listo para instalar', 'Ready to install')}</small></div></div>
    {status && (transfer ? <progress value={transfer.received} max={transfer.total} aria-label={t('Descarga del modelo', 'Model download')} /> :
      <div className="voice-engine-actions">
        {status.installed && !status.fast?.installed && status.fast && <button className="button secondary" disabled={pending || engineId === 'kokoro'} onClick={() => void run(model.installFast)}>
          <Download size={17} />{t('Instalar FP32 rápido', 'Install fast FP32')} · {fileSize(status.fast.total)}</button>}
        <button className={'button ' + (status.installed ? 'secondary' : 'primary')} disabled={pending || engineId === 'kokoro'} onClick={() => void run(status.installed ? model.remove : model.install)}>
          {status.installed ? <Trash2 size={17} /> : <Download size={17} />}{status.installed ? t('Eliminar modelo', 'Remove model') : t('Instalar modelo', 'Install model')}</button>
      </div>)}
    {(error || status?.error || status?.fast?.error) && <p className="form-error" role="status">{errorText(error || status?.error || status?.fast?.error || '', t)}</p>}
  </section>;
}

export function VoiceStudio() {
  const t = useCopy();
  const s = useStudio();
  const voices = useVoices().filter(voice => voice.installed && canUseInChat(voice));
  const [choice, setChoice] = useState('');
  const [text, setText] = useState<string | null>(null);
  const voice = voices.find(item => keyFor(item) === choice);
  const ownText = text ?? sample(voice?.language ?? s.language);
  return <>
    <PageTitle title="Voice Studio" description={t('Prueba un texto y ajusta cómo se escucha antes de usarlo con el chat.', 'Try a script and tune the sound before using it with chat.')} />
    <form className="panel editor-panel" onSubmit={event => {
      event.preventDefault();
      s.preview({ text: ownText.trim(), title: 'Voice Studio', language: voice?.language ?? s.language, voice });
    }}>
      <label>{t('Voz', 'Voice')}<select value={voice ? choice : ''} onChange={event => setChoice(event.target.value)}>
        <option value="">{t('Predeterminada según idioma', 'Default for current language')}</option>
        {voices.map(item => <option key={keyFor(item)} value={keyFor(item)}>{item.name} · {item.locale} · {engineName[item.engine]}</option>)}
      </select></label>
      <label>{t('Texto de prueba', 'Sample text')}<textarea value={ownText} maxLength={500} rows={5} onChange={event => setText(event.target.value)} /></label>
      <label>{t('Velocidad', 'Speed')} · {s.speed.toFixed(2)}×<input type="range" min="0.5" max="2" step="0.05" value={s.speed} onChange={event => s.prefs({ speed: Number(event.target.value) })} /></label>
      <button type="submit" className="button primary" disabled={!ownText.trim() || s.state !== 'idle'}><Play size={18} />{t('Escuchar texto', 'Listen to text')}</button>
    </form>
    <VoiceRouting voices={voices} />
  </>;
}
