import { useCallback, useEffect, useRef, useState } from 'react';
import { MonitorPlay, Play, Upload } from 'lucide-react';
import { localRequest, postLocal } from '../../../packages/core/local-api';
import { errorText, useCopy } from './i18n';
import { useStudio } from './store';

type Kind = 'follow' | 'gift';
type Slot = 'audio' | 'video';
type Rule = { enabled: boolean; text: string; seconds: number; volume: number; audio: string | null; video: string | null };
type Preview = { audio?: string; video?: string; text: string; volume: number; seconds: number };
const path = '/tiktok/alerts';
const accepts = { video: '.mp4,.webm', audio: '.mp3,.wav,.ogg' };

function AlertPreview({ clip, close }: { clip: Preview; close: () => void }) {
  const t = useCopy();
  const audio = useRef<HTMLAudioElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    for (const player of [audio.current, video.current]) {
      if (!player) continue;
      player.volume = clip.volume / 100;
      void player.play().catch(() => {});
    }
    const timer = window.setTimeout(close, clip.seconds * 1000);
    return () => window.clearTimeout(timer);
  }, [clip, close]);
  return <div className="tiktok-alert-preview" aria-label={t('Vista previa de la alerta', 'Alert preview')}>
    {clip.video && <video ref={video} src={clip.video} muted={Boolean(clip.audio)} playsInline controls />}
    <p role="status">{clip.text}</p>
    {clip.audio && <audio ref={audio} src={clip.audio} controls aria-label={t('Sonido de la alerta', 'Alert sound')} />}
  </div>;
}

export function TikTokAlerts() {
  const t = useCopy();
  const obsAttached = useStudio(state => state.obs?.attached);
  const language = useStudio(state => state.language);
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<Kind>('follow');
  const [rules, setRules] = useState<Record<Kind, Rule>>();
  const [edits, setEdits] = useState<Partial<Record<Kind, Rule>>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<Preview>();
  const closePreview = useCallback(() => setPreview(undefined), []);
  const initial = rules?.[kind];
  const rule = edits[kind] ?? initial;
  const dirty = Boolean(initial && rule && JSON.stringify(initial) !== JSON.stringify(rule));
  const defaultText = kind === 'follow' ? t('¡Gracias por seguir, {usuario}!', 'Thanks for following, {usuario}!')
    : t('¡{usuario} envió {regalo} ×{cantidad}!', '{usuario} sent {regalo} ×{cantidad}!');

  useEffect(() => () => {
    for (const url of [preview?.audio, preview?.video]) if (url) URL.revokeObjectURL(url);
  }, [preview]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    setMessage('');
    try { await action(); }
    catch (reason) { setError(errorText(reason instanceof Error ? reason.message : 'request_failed', t)); }
    finally { setBusy(false); }
  }

  function update(values: Partial<Rule>) {
    if (rule) setEdits(previous => ({ ...previous, [kind]: { ...rule, ...values } }));
  }

  async function changeMedia(slot: Slot, file?: File) {
    const route = path + '/' + kind + '/media/' + slot;
    let format: string | null = null;
    if (file) {
      if (file.size > 24 * 1024 * 1024) throw Error('alert_asset_size');
      const response = await localRequest(route, { method: 'POST', body: file, signal: AbortSignal.timeout(20000) });
      format = (await response.json() as Rule)[slot];
    } else await localRequest(route, { method: 'DELETE' });
    if (rules) setRules({ ...rules, [kind]: { ...rules[kind], [slot]: format } });
    setEdits(previous => previous[kind] ? { ...previous, [kind]: { ...previous[kind], [slot]: format } } : previous);
    setPreview(undefined);
    setMessage(file ? t('Archivo guardado', 'File saved') : t('Archivo retirado', 'File removed'));
  }

  async function playPreview(rule: Rule) {
    setPreview(undefined);
    const next: Preview = {
      text: (rule.text.trim() || defaultText).replaceAll('{usuario}', 'LunaPixel')
        .replaceAll('{regalo}', t('Rosa', 'Rose')).replaceAll('{cantidad}', '3'),
      seconds: rule.seconds, volume: rule.volume,
    };
    try {
      for (const slot of ['video', 'audio'] as const) {
        if (!rule[slot]) continue;
        const result = await localRequest(path + '/' + kind + '/media/' + slot, { signal: AbortSignal.timeout(12000) });
        next[slot] = URL.createObjectURL(await result.blob());
      }
    } catch (reason) {
      for (const url of [next.video, next.audio]) if (url) URL.revokeObjectURL(url);
      throw reason;
    }
    setPreview(next);
  }

  return <details className="live-help tiktok-alerts" onToggle={event => {
    const expanded = event.currentTarget.open;
    setOpen(expanded);
    if (expanded && !rules && !busy) void run(async () => setRules(await (await localRequest(path)).json()));
    if (!expanded) setPreview(undefined);
  }}>
    <summary>{t('Alertas de TikTok LIVE', 'TikTok LIVE alerts')}</summary>
    <p className="hint">{t('Personaliza lo que aparece en la fuente de OBS al recibir un seguidor o un regalo.',
      'Customize what appears in the OBS source when you get a follower or a gift.')}</p>
    {open && rule && <div className="tiktok-alert-fields">
      <label>{t('Tipo de alerta', 'Alert type')}
        <select value={kind} disabled={busy} onChange={event => {
          setKind(event.target.value as Kind); setPreview(undefined); setMessage(''); setError('');
        }}>
          <option value="follow">{t('Nuevo seguidor', 'New follower')}</option>
          <option value="gift">{t('Regalos de TikTok', 'TikTok gifts')}</option>
        </select>
      </label>
      <label className="checkbox"><input type="checkbox" checked={rule.enabled} disabled={busy}
        onChange={event => update({ enabled: event.target.checked })} />{t('Activar esta alerta en directo', 'Enable this alert on stream')}</label>
      <label>{t('Mensaje de la alerta', 'Alert message')}
        <input maxLength={140} value={rule.text} placeholder={defaultText} disabled={busy} onChange={event => update({ text: event.target.value })} />
        <small className="hint">{kind === 'follow' ? t('Puedes usar {usuario}.', 'You can use {usuario}.')
          : t('Puedes usar {usuario}, {regalo} y {cantidad}.', 'You can use {usuario}, {regalo}, and {cantidad}.')}</small>
      </label>
      <div className="tiktok-alert-pair">
        <label>{t('Duración (segundos)', 'Duration (seconds)')}
          <select disabled={busy} value={rule.seconds} onChange={event => update({ seconds: Number(event.target.value) })}>
            {Array.from({ length: 19 }, (_, index) => index + 2).map(seconds => <option key={seconds}>{seconds}</option>)}
          </select>
        </label>
        <label>{t('Volumen', 'Volume')} · {rule.volume}%
          <input type="range" min={0} max={100} value={rule.volume} disabled={busy} onChange={event => update({ volume: Number(event.target.value) })} />
        </label>
      </div>
      <div className="tiktok-alert-pair">
        {(['video', 'audio'] as const).map(slot => {
          const video = slot === 'video';
          const label = video ? t('Video', 'Video') : t('Sonido', 'Sound');
          return <div className="tiktok-alert-file" key={slot}>
            <label>{label}<small className="hint">{video ? 'MP4 / WebM' : 'MP3 / WAV / OGG'} · 24 MiB</small>
              <input key={kind} type="file" accept={accepts[slot]} disabled={busy} aria-label={label} onChange={event => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) void run(() => changeMedia(slot, file));
              }} />
            </label>
            {rule[slot] && <button type="button" className="button secondary small" disabled={busy}
              onClick={() => void run(() => changeMedia(slot))}>{t('Quitar', 'Remove')} {label.toLowerCase()} · {rule[slot]}</button>}
          </div>;
        })}
      </div>
      <div className="actions">
        <button className="button primary" type="button" disabled={busy || !dirty} onClick={() => void run(async () => {
          const saved = await postLocal<Rule>(path + '/' + kind, rule);
          setRules(previous => previous && ({ ...previous, [kind]: saved }));
          setEdits(previous => ({ ...previous, [kind]: saved }));
          setMessage(t('Alerta guardada', 'Alert saved'));
        })}><Upload size={16} />{t('Guardar alerta', 'Save alert')}</button>
        <button className="button secondary" type="button" disabled={busy}
          onClick={() => void run(() => playPreview(rule))}><Play size={16} />{t('Vista previa', 'Preview')}</button>
        <button className="button secondary" type="button" disabled={busy || dirty || !obsAttached} onClick={() => void run(async () => {
          await localRequest('/obs/alert-test/' + kind + '?language=' + language, { method: 'POST' });
          setMessage(t('Prueba enviada a OBS', 'Test sent to OBS'));
        })}><MonitorPlay size={16} />{t('Probar en OBS', 'Test in OBS')}</button>
      </div>
      {preview && <AlertPreview clip={preview} close={closePreview} />}
    </div>}
    {open && error && <p role="alert" className="form-error">{error}</p>}
    {open && (busy || message) && <p role="status" className="hint">{busy ? t('Un momento…', 'Working…') : message}</p>}
  </details>;
}
