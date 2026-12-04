import { useEffect, useState } from 'react';
import { Headphones, Radio } from 'lucide-react';
import { audioMeter } from '../../../packages/core/engines';
import { remoteSignal } from '../../../packages/core/obs';
import { useCopy } from './i18n';
import { useStudio } from './store';

const decibels = (gain: number) => gain > 0 ? Math.max(-42, 20 * Math.log10(gain)) : -42;

export function OutputLevel() {
  const t = useCopy();
  const { prefs, volume, obsVolume, output, state, engineId } = useStudio();
  const [peak, setPeak] = useState(-42);
  const browser = engineId === 'browser';
  const measuring = state === 'playing' && !browser;
  useEffect(() => {
    if (!measuring) return;
    const values = new Float32Array(256);
    const tick = () => {
      const meter = audioMeter();
      let sample = remoteSignal()?.peak ?? 0;
      if (meter) {
        meter.getFloatTimeDomainData(values);
        sample = values.reduce((max, value) => Math.max(max, Math.abs(value)), 0);
      }
      setPeak(value => Math.max(decibels(sample), value - 4));
    };
    const timer = setInterval(tick, 65);
    return () => { clearInterval(timer); setPeak(-42); };
  }, [measuring]);
  const volumeDb = Math.min(browser ? 0 : 12, decibels(output === 'obs' ? obsVolume : volume));
  const displayed = volumeDb <= -42 ? '−∞' : (volumeDb > 0 ? '+' : '') + volumeDb.toFixed(1);
  const destination = output === 'obs' ? 'OBS' : t('Escritorio', 'Desktop');
  return <div className="output-level">
    <div className="output-label">
      <label htmlFor="output-gain" title={browser ? t('Web Speech aplica el ajuste en la siguiente locución', 'Web Speech applies the setting to the next utterance') : undefined}>
        {output === 'obs' ? <Radio size={14} /> : <Headphones size={14} />}{destination}
      </label>
      <output htmlFor="output-gain">{displayed} dB</output>
    </div>
    <input id="output-gain" aria-label={t('Nivel de salida de voz', 'Voice output level')} aria-valuetext={displayed + ' dB'}
      type="range" min="-42" max={browser ? 0 : 12} step=".5" value={volumeDb}
      onChange={event => {
        const db = Number(event.target.value);
        const gain = db <= -42 ? 0 : 10 ** (db / 20);
        prefs(output === 'obs' ? { obsVolume: gain } : { volume: gain });
      }} />
    {browser ? <small>{t('Nivel para la siguiente locución', 'Level for the next utterance')}</small> :
      <div className="peak-level">
        <meter aria-label={t('Pico de señal de voz', 'Voice signal peak')} min={0} max={42} low={6} high={39} optimum={31} value={Math.min(42, peak + 42)} />
        <span aria-hidden="true">dBFS</span>
      </div>}
  </div>;
}
