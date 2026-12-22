import { useEffect } from 'react';
import type { ReactNode } from 'react';
import { ArrowUpRight, AudioLines, CirclePause, Globe2, Play, Repeat2, SkipForward, VolumeX, X } from 'lucide-react';
import { Waveform } from '../../../packages/ui/Brand';
import { model } from '../../../packages/core/engines';
import { errorText, useCopy } from './i18n';
import { useStudio } from './store';
import { voiceCatalog } from '../../../packages/core/voice-catalog';
import { OutputLevel } from './OutputLevel';

export function useLocalEngines() {
  useEffect(() => {
    const get = useStudio.getState;
    get().refreshBrowser();
    window.speechSynthesis?.addEventListener('voiceschanged', get().refreshBrowser);
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    let catalogRevision = "";
    const check = async () => {
      const status = await model.status().catch(() => null);
      if (!alive) return;
      get().setModel(status);
      if (status) {
        const revision = JSON.stringify([status.installed, 
          status.piperJob?.id, status.piperJob?.downloading, status.piperJob?.error]);
        if (revision !== catalogRevision) {
          const catalog = await voiceCatalog.list().catch(() => null);
          if (!alive) return;
          if (catalog) {
            useStudio.setState({ catalog });
            catalogRevision = revision;
          }
        }
      } else if (catalogRevision) {
        useStudio.setState({ catalog: null });
        catalogRevision = '';
      }
      timer = setTimeout(check, status?.downloading || status?.piperJob?.downloading ? 500 : 2250);
    };
    void check();
    const tick = setInterval(get().expire, 1000);
    return () => {
      alive = false;
      clearTimeout(timer);
      clearInterval(tick);
      window.speechSynthesis?.removeEventListener('voiceschanged', get().refreshBrowser);
    };
  }, []);
}
export function Locale() {
  const t = useCopy();
  const language = useStudio(state => state.language);
  const prefs = useStudio(state => state.prefs);
  return <button type="button" className="locale" aria-label={t('Cambiar a inglés', 'Switch to Spanish')}
    onClick={() => prefs({ language: language === 'es' ? 'en' : 'es' })}>
    <Globe2 size={16} /><span>{language.toUpperCase()}</span>
  </button>;
}
export function StudioLink({ children }: { children: string }) {
  return <a className="button primary" href="#studio">{children}<ArrowUpRight size={18} /></a>;
}
export function Player({ embedded = false }: { embedded?: boolean }) {
  const s = useStudio();
  const t = useCopy();
  const labels = { idle: t('En espera', 'Standing by'), loading: t('Sintetizando…', 'Synthesizing…'), paused: t('En pausa', 'Paused'), playing: t('Reproduciendo', 'Playing') };
  const action = s.state === 'playing' ? t('Pausar', 'Pause') : s.state === 'paused' ? t('Reanudar', 'Resume') : t('Reproducir cola', 'Play queue');
  const repeatTrack = s.track ?? s.previous;
  const repeatEngine = repeatTrack?.voice?.engine;
  return <div className={embedded ? 'player embedded' : 'player'} aria-label={t('Reproductor', 'Player')} role="region">
    {s.error && <div className="player-error" role="status"><span>{errorText(s.error, t)}</span>
      <button className="icon small" aria-label={t('Cerrar aviso', 'Dismiss notice')} onClick={() => useStudio.setState({ error: '' })}><X size={15} /></button></div>}
    <div className="track">
      <span className="track-icon"><AudioLines size={22} /></span>
      <div><strong>{s.track?.title ?? <><span className='track-full'>{t('Audio del estudio', 'Studio audio')}</span><span className='track-short'>Audio</span></>}</strong>
        <small aria-live="polite">{s.muted ? t('Silenciado', 'Muted') : labels[s.state]}{s.track?.voice && ' · ' + s.track.voice.name}</small></div>
    </div>
    <div className="transport">
      <button className="icon" aria-label={t('Repetir', 'Repeat')} title={t('Repetir', 'Repeat')} disabled={!repeatTrack ||
        repeatEngine === 'azure' || (repeatEngine === 'elevenlabs' && !repeatTrack.sample) ||
        s.muted || s.state === 'loading'} onClick={s.repeat}><Repeat2 size={18} /></button>
      <button className="icon play" aria-label={action} title={action} onClick={s.play} disabled={s.muted || s.state === 'loading' || (s.state === 'idle' && !s.queue.length)}>
        {s.state === 'playing' ? <CirclePause size={21} /> : <Play size={19} />}
      </button>
      <button className="icon" aria-label={s.state === 'loading' ? t('Cancelar generación', 'Cancel generation') : t('Saltar', 'Skip')}
        title={s.state === 'loading' ? t('Cancelar generación', 'Cancel generation') : t('Saltar', 'Skip')} disabled={s.state === 'idle'} onClick={s.skip}><SkipForward size={19} /></button>
    </div>
    <div className="signal"><Waveform playing={s.state === 'playing' && s.engineId !== 'browser'} />
      <small>{s.engineId === 'browser' ? t('Web Speech · sin señal PCM', 'Web Speech · no PCM signal') : s.output === 'obs' ? t('Señal en OBS', 'Signal in OBS') : t('Señal de audio', 'Audio signal')}</small>
    </div>
    <OutputLevel />
    <button className={'icon mute ' + (s.muted ? 'selected' : '')} title={t('Silencio de emergencia', 'Emergency mute')} aria-label={t('Silencio de emergencia', 'Emergency mute')} aria-pressed={s.muted} onClick={s.setMuted}><VolumeX size={19} /></button>
  </div>;
}


export function PageTitle({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return <header className="page-title"><div><h1>{title}</h1><p>{description}</p></div>{action}</header>;
}
