import { useEffect, useId, useState } from 'react';
import { AudioLines, Headphones, SlidersHorizontal, Volume2, VolumeX } from 'lucide-react';
import { audioMeter } from '../../../packages/core/engines';
import { remoteSignal } from '../../../packages/core/obs';
import type { OutputRoute } from '../../../packages/types';
import { useCopy } from './i18n';
import { useStudio } from './store';

const gainFloor = -42;
const signalFloor = -60;
const db = (amplitude: number) => amplitude > 0 ? 20 * Math.log10(amplitude) : -Infinity;
const signed = (value: number, digits = 1) => (value > 0 ? '+' : '') + value.toFixed(digits);
const ticks = [-60, -40, -20, -10, 0];

function usePeak(route: OutputRoute, active: boolean) {
  const [peak, setPeak] = useState(signalFloor);
  useEffect(() => {
    if (!active) return;
    const values = new Float32Array(256);
    const tick = () => {
      let sample = 0;
      if (route === 'obs') {
        const signal = remoteSignal();
        if (signal?.state === 'playing') sample = signal.peak;
      } else {
        const meter = audioMeter();
        if (meter) {
          meter.getFloatTimeDomainData(values);
          for (const value of values) sample = Math.max(sample, Math.abs(value));
        }
      }
      setPeak(previous => Math.min(0, Math.max(signalFloor, previous - 8, db(sample))));
    };
    tick();
    const timer = window.setInterval(tick, 100);
    return () => { window.clearInterval(timer); setPeak(signalFloor); };
  }, [route, active]);
  return active ? peak : signalFloor;
}

function Signal({ peak, compact, label }: { peak: number; compact: boolean; label: string }) {
  const t = useCopy();
  const value = peak <= signalFloor ? '−∞' : signed(peak);
  const count = compact ? 20 : 30;
  return <div className={'mixer-signal' + (compact ? ' compact-signal' : '')}>
    <div className="mixer-signal-label">{!compact && <span>{t('Nivel de señal de voz', 'Voice signal level')}</span>}
      <span className="signal-reading" aria-hidden="true">{value} dBFS</span></div>
    <meter className="sr-only" aria-label={label} aria-valuetext={value + ' dBFS'} min={0} max={60} value={peak - signalFloor} />
    <div className="mixer-segments" aria-hidden="true">
      {Array.from({ length: count }, (_, index) => {
        const threshold = signalFloor + (index + 1) * 60 / count;
        const color = threshold >= -3 ? 'red' : threshold >= -14 ? 'yellow' : 'green';
        return <span key={index} className={threshold <= peak ? color : ''} />;
      })}
    </div>
    {!compact && <div className="mixer-scale" aria-hidden="true">{ticks.map(tick =>
      <span key={tick} style={{ left: (tick + 60) / .6 + '%' }}>{tick < 0 ? '−' + Math.abs(tick) : '0 dBFS'}</span>)}</div>}
  </div>;
}

function OutputChannel({ route, compact = false }: { route: OutputRoute; compact?: boolean }) {
  const t = useCopy();
  const input = useId();
  const { prefs, volume, obsVolume, desktopMuted, obsMuted, output, state, engineId, muted, obs } = useStudio();
  const isObs = route === 'obs';
  const gain = isObs ? obsVolume : volume;
  const channelMuted = isObs ? obsMuted : desktopMuted;
  const connected = !isObs || obs?.attached === true;
  const selected = route === output;
  const systemVoice = !isObs && selected && engineId === 'browser';
  const peak = usePeak(route, connected && selected && state === 'playing' && !muted && !channelMuted && !systemVoice);
  const name = isObs ? t('Salida OBS', 'OBS output') : t('Audio de escritorio', 'Desktop audio');
  const stateText = !connected ? t('Desconectado', 'Disconnected') : channelMuted || muted ? t('Silenciado', 'Muted')
    : selected ? t('Activo', 'Active') : t('Disponible', 'Available');
  const muteLabel = channelMuted ? t('Activar sonido', 'Unmute audio') : t('Silenciar audio', 'Mute audio');
  const maximum = systemVoice ? 0 : 12;
  const gainDb = Math.max(gainFloor, Math.min(maximum, db(gain)));
  const technical = gain > 0 ? signed(gainDb) : '−∞';
  const percent = Math.round(100 * Math.min(systemVoice ? 1 : 4, gain));
  const Icon = isObs ? AudioLines : Headphones;
  const Speaker = channelMuted ? VolumeX : Volume2;
  return <div className={compact ? 'output-level' : 'mixer-channel'} role="group" aria-label={name}>
    {!compact && <div className="mixer-channel-title"><h3><Icon size={17} />{name}</h3>
      <span className={'mixer-status' + (connected && selected && !channelMuted && !muted ? ' active' : '')}>{stateText}</span></div>}
    <div className="output-label">
      <label htmlFor={input}>{compact ? <><Icon size={14} />{isObs ? 'OBS' : t('Escritorio', 'Desktop')}</> : t('Volumen', 'Volume')}</label>
      <span className="mixer-gain">{!compact && <strong>{percent}%</strong>} <output htmlFor={input}>{technical} dB</output></span>
    </div>
    <input id={input} aria-label={compact ? t('Nivel de salida de voz', 'Voice output level') : t('Volumen · ', 'Volume · ') + name}
      aria-valuetext={percent + '% · ' + technical + ' dB'} type="range" min={gainFloor} max={maximum} step=".5" value={gainDb}
      onChange={event => {
        const level = Number(event.target.value);
        const next = level <= gainFloor ? 0 : 10 ** (level / 20);
        prefs(isObs ? { obsVolume: next } : { volume: next });
      }} />
    {systemVoice ? <small className="hint">{t('Web Speech aplica la ganancia a la siguiente locución y no entrega señal PCM.',
      'Web Speech applies gain to the next utterance and does not provide PCM data.')}</small> :
      <Signal peak={peak} compact={compact} label={t('Pico de señal de voz', 'Voice signal peak') + (compact ? '' : ' · ' + name)} />}
    {!compact && <button type="button" className="button secondary mixer-mute" aria-label={muteLabel + ' · ' + name} title={muteLabel}
      aria-pressed={channelMuted} onClick={() => prefs(isObs ? { obsMuted: !channelMuted } : { desktopMuted: !channelMuted })}>
      <Speaker size={17} />{muteLabel}
    </button>}
  </div>;
}

export function OutputLevel() {
  const route = useStudio(state => state.output);
  return <OutputChannel route={route} compact />;
}

export function AudioMixer() {
  const t = useCopy();
  return <section className="panel audio-mixer" id="audio-mixer" aria-labelledby="mixer-title">
    <h2 id="mixer-title"><SlidersHorizontal size={21} />{t('Mezclador de audio', 'Audio mixer')}</h2>
    <OutputChannel route="desktop" />
    <OutputChannel route="obs" />
  </section>;
}
