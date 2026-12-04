import { useState } from 'react';
import { AudioLines, Download, ExternalLink, Headphones, Heart, Play, Search, Square, Trash2 } from 'lucide-react';
import { kokoroVoices, model } from '../../../packages/core/engines';
import type { Voice } from '../../../packages/types';
import { VoiceRouting } from './VoiceRouting';
import { errorText, sample, useCopy } from './i18n';
import { keyFor, useStudio } from './store';
import { PageTitle } from './Shared';

export function useVoices() {
  const { browser, modelStatus } = useStudio();
  return [...kokoroVoices(Boolean(modelStatus?.installed)), ...browser];
}
export function Library() {
  const t = useCopy();
  const voices = useVoices();
  const s = useStudio();
  const [term, setTerm] = useState('');
  const [language, setLanguage] = useState('');
  const [engine, setEngine] = useState('');
  const [favorite, setFavorite] = useState(false);
  const filtered = voices.filter(voice => (!language || voice.language === language) && (!engine || voice.engine === engine) &&
    (!favorite || s.favorites.includes(keyFor(voice))) && (voice.name + ' ' + voice.locale).toLowerCase().includes(term.trim().toLowerCase()));
  return <>
    <PageTitle title={t('Biblioteca de voces', 'Voice library')} description={t('Escuchar reproduce una muestra. Usar voz cambia la voz del chat para el idioma indicado.', 'Listen plays a sample. Use voice changes the chat voice for the listed language.')} />
    <ModelPanel />
    <div className="filters">
      <label className="search"><Search size={18} /><input value={term} onChange={event => setTerm(event.target.value)} placeholder={t('Buscar una voz', 'Find a voice')} aria-label={t('Buscar una voz', 'Find a voice')} /></label>
      <select value={language} onChange={event => setLanguage(event.target.value)} aria-label={t('Filtrar idioma', 'Filter by language')}><option value="">{t('Todos los idiomas', 'All languages')}</option><option value="es">Español</option><option value="en">English</option></select>
      <select value={engine} onChange={event => setEngine(event.target.value)} aria-label={t('Filtrar motor', 'Filter by engine')}><option value="">{t('Todos los motores', 'All engines')}</option><option value="kokoro">Kokoro</option><option value="browser">Web Speech</option></select>
      <button className="button secondary" aria-pressed={favorite} onClick={() => setFavorite(!favorite)}><Heart size={16} />{t('Favoritas', 'Favorites')}</button>
    </div>
    {s.muted && <p className="hint library-notice" role="status">{t('Desactiva el silencio de emergencia en el reproductor para escuchar muestras.', 'Turn off emergency mute in the player to hear samples.')}</p>}
    <section className="panel voice-list" aria-label={t('Resultados de voces', 'Voice results')}>
      {filtered.length ? filtered.map(voice => <VoiceRow voice={voice} key={keyFor(voice)} />) : <div className="empty"><Headphones size={28} /><strong>{t('No hay voces con estos filtros', 'No voices match these filters')}</strong></div>}
    </section>
    <p className="hint">{t('Web Speech solo enumera voces locales ES/EN. Sus condiciones de uso dependen del proveedor de cada voz.', 'Web Speech lists only local ES/EN voices. Usage terms depend on each voice provider.')}</p>
  </>;
}

function VoiceRow({ voice }: { voice: Voice }) {
  const t = useCopy();
  const s = useStudio();
  const id = keyFor(voice);
  const saved = s.favorites.includes(id);
  const selected = s.voiceIds[voice.language] === id;
  const track = s.track;
  const sampling = track?.voice && track.title === voice.name && !track.source && keyFor(track.voice) === id;
  const loading = sampling && s.state === 'loading';
  const voiceLanguage = voice.language.toUpperCase();
  const action = sampling ? t('Detener muestra', 'Stop sample') : t('Escuchar', 'Listen');
  return <article className="voice-row">
    <span className="track-icon"><AudioLines size={22} /></span>
    <div className="voice-details"><h3>{voice.name}</h3><p>{voice.locale} · {voice.engine === 'kokoro' ? 'Kokoro' : 'Web Speech'} · {voice.installed ? t('Disponible', 'Available') : t('Requiere modelo', 'Model required')}</p>
      <details><summary>{t('Detalles de la voz', 'Voice details')}</summary><p>{voice.engine === 'kokoro' ? t('Voz sintética de Kokoro 82M para narración.', 'Kokoro 82M synthetic voice for narration.') : t('Voz instalada en el dispositivo.', 'Voice installed on your device.')}</p>
        <p>{voice.license ?? t('Licencia según proveedor', 'Provider license')} · {voice.commercial === 'per-license' ? t('Uso comercial según la licencia', 'Commercial use subject to license') : t('Uso comercial sin verificar', 'Commercial use unverified')}</p>
        {voice.engine === 'kokoro' && <a className="text-link" href={voice.origin} target="_blank" rel="noreferrer">{t('Origen y acento', 'Source and accent')}<ExternalLink size={13} /></a>}
      </details>
    </div>
    <div className="voice-actions">
      <button className="icon" aria-label={t('Favorita ', 'Favorite ') + voice.name} aria-pressed={saved} onClick={() => s.prefs({ favorites: saved ? s.favorites.filter(item => item !== id) : [...s.favorites, id] })}><Heart size={18} fill={saved ? 'currentColor' : 'none'} /></button>
      <button className="button secondary small-button" disabled={!sampling && (!voice.installed || s.state !== 'idle' || s.muted)}
        aria-label={sampling ? action + ' · ' + voice.name : t('Escuchar ', 'Listen to ') + voice.name}
        onClick={() => sampling ? s.skip() : s.preview({ title: voice.name, text: sample(voice.language), language: voice.language, voice })}>
        {sampling ? <Square size={15} /> : <Play size={15} />}{action}
      </button>
      <button className="button secondary small-button" disabled={!voice.installed} aria-pressed={selected}
        onClick={() => s.prefs({ voiceIds: { ...s.voiceIds, [voice.language]: selected ? '' : id } })}>
        {selected ? t('Predeterminada', 'Default') + ' · ' + voiceLanguage : t('Usar voz', 'Use voice')}
      </button>
      {sampling && <small className="voice-sample-status" role="status">{loading ? t('Preparando muestra…', 'Preparing sample…') :
        s.state === 'paused' ? t('Muestra en pausa', 'Sample paused') : t('Reproduciendo muestra', 'Playing sample')}</small>}
    </div>
  </article>;
}

function ModelPanel() {
  const t = useCopy();
  const { modelStatus: status, setModel, engineId } = useStudio();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const action = async () => {
    setPending(true);
    setError('');
    try {
      await (status?.installed ? model.remove() : model.install());
      setModel(await model.status());
    } catch (error) {
      setError(error instanceof Error ? error.message : 'request_failed');
    } finally { setPending(false); }
  };
  return <section className="panel model-panel" aria-labelledby="model-title">
    <div className="model-info"><span className="track-icon"><AudioLines size={23} /></span><div><h2 id="model-title">Kokoro 82M</h2><p>{t('Síntesis local en CPU · INT8 · 142,3 MB · Apache-2.0', 'Local CPU synthesis · INT8 · 142.3 MB · Apache-2.0')}</p>
      <small>{!status ? t('Inicia el servicio de voz local para administrar el modelo.', 'Start the local voice service to manage the model.') : status.installed ? t('Modelo verificado y disponible', 'Verified model available') : status.downloading ? t('Descargando y verificando…', 'Downloading and verifying…') : t('Listo para instalar', 'Ready to install')}</small></div></div>
    {status && (status.downloading ? <progress value={status.received} max={status.total} aria-label={t('Descarga del modelo', 'Model download')} /> :
      <button className={'button ' + (status.installed ? 'secondary' : 'primary')} disabled={pending || engineId === 'kokoro'} onClick={() => void action()}>
        {status.installed ? <Trash2 size={17} /> : <Download size={17} />}{status.installed ? t('Eliminar modelo', 'Remove model') : t('Instalar modelo', 'Install model')}</button>)}
    {(error || status?.error) && <p className="form-error" role="status">{errorText(error || status?.error || '', t)}</p>}
  </section>;
}

export function VoiceStudio() {
  const t = useCopy();
  const s = useStudio();
  const voices = useVoices().filter(voice => voice.installed);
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
        {voices.map(voice => <option key={keyFor(voice)} value={keyFor(voice)}>{voice.name} · {voice.locale}</option>)}
      </select></label>
      <label>{t('Texto de prueba', 'Sample text')}<textarea value={ownText} maxLength={500} rows={5} onChange={event => setText(event.target.value)} /></label>
      <label>{t('Velocidad', 'Speed')} · {s.speed.toFixed(2)}×<input type="range" min="0.5" max="2" step="0.05" value={s.speed} onChange={event => s.prefs({ speed: Number(event.target.value) })} /></label>
      <button type="submit" className="button primary" disabled={!ownText.trim() || s.state !== 'idle'}><Play size={18} />{t('Escuchar texto', 'Listen to text')}</button>
    </form>
    <VoiceRouting voices={voices} />
  </>;
}
