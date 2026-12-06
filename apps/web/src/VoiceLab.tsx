import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { AudioLines, Check, Download, Mic, Square } from 'lucide-react';
import { localRequest, postLocal } from '../../../packages/core/local-api';
import type { Language, Voice } from '../../../packages/types';
import { displayLanguage, errorText, useCopy } from './i18n';
import { PageTitle } from './Shared';
import { currentVoices, keyFor, refreshVoiceCatalog, useStudio } from './store';

type VoiceDevice = 'cpu' | 'cuda' | 'cuda-graphs';
type LabStatus = {
  installed: boolean; stage: 'idle' | 'dependencies' | 'model' | 'warming'; error: string | null;
  phrases: Record<Language, string[]>; device: VoiceDevice; cudaRuntime: boolean; cudaGraphsRuntime?: boolean; warm: boolean;
  gpu?: { name?: string; freeMiB?: number }; deviceError?: string;
  cudaPackage?: { available: boolean; stage: 'idle' | 'downloading' | 'verifying'; error: string | null };
  preparedVoices?: string[];
};
const rate = 24_000;
const seconds = 9;

async function capture(deviceId: string, signal: AbortSignal, onStart: (stop: () => void) => void) {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') throw Error('voice_lab_mic');
  const audio: MediaTrackConstraints = { channelCount: 1 };
  if (deviceId) audio.deviceId = { exact: deviceId };
  const stream = await navigator.mediaDevices.getUserMedia({ audio, video: false });
  try {
    signal.throwIfAborted();
    const blob = await new Promise<Blob>((resolve, reject) => {
      const recorder = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      const stop = () => { if (recorder.state !== 'inactive') recorder.stop(); };
      recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
      const timeout = window.setTimeout(stop, seconds * 1000);
      const cleanup = () => {
        window.clearTimeout(timeout);
        signal.removeEventListener('abort', stop);
      };
      recorder.onstop = () => { cleanup(); resolve(new Blob(chunks, { type: recorder.mimeType })); };
      recorder.onerror = () => { cleanup(); reject(Error('voice_lab_mic')); };
      signal.addEventListener('abort', stop, { once: true });
      try { recorder.start(); } catch (error) { cleanup(); reject(error); return; }
      onStart(stop);
    });
    signal.throwIfAborted();
    return blob;
  } finally {
    stream.getTracks().forEach(track => track.stop());
  }
}

async function pcmClip(blob: Blob) {
  const context = new AudioContext({ sampleRate: rate });
  try {
    const audio = await context.decodeAudioData(await blob.arrayBuffer());
    const size = Math.min(audio.length, seconds * rate);
    if (size < rate) throw Error('recording_length');
    const samples = new Int16Array(size);
    const channels = Array.from({ length: audio.numberOfChannels }, (_, index) => audio.getChannelData(index));
    let audible = 0, clipped = 0, energy = 0;
    for (let index = 0; index < size; index++) {
      const value = channels.reduce((sum, channel) => sum + channel[index], 0) / channels.length;
      if (Math.abs(value) >= .985) clipped++;
      samples[index] = Math.round(Math.max(-1, Math.min(1, value)) * 32767);
      energy += value * value;
      if ((index + 1) % 480 === 0) {
        if (energy / 480 >= .012 ** 2) audible++;
        energy = 0;
      }
    }
    if (audible < 42) throw Error('recording_quiet');
    if (clipped / size > .008) throw Error('recording_clipped');
    const bytes = new Uint8Array(samples.buffer);
    let binary = '';
    for (let index = 0; index < bytes.length; index += 8192) binary += String.fromCharCode(...bytes.subarray(index, index + 8192));
    return btoa(binary);
  } finally { await context.close(); }
}

export function VoiceLab() {
  const t = useCopy();
  const s = useStudio();
  const [status, setStatus] = useState<LabStatus | null>(null);
  const [language, setLanguage] = useState<Language>(s.language);
  const [microphone, setMicrophone] = useState('');
  const [inputs, setInputs] = useState<MediaDeviceInfo[] | null>(null);
  const [detecting, setDetecting] = useState(false);
  const [deviceError, setDeviceError] = useState('');
  const [index, setIndex] = useState(0);
  const [clips, setClips] = useState<Array<string | null>>([null, null, null]);
  const [name, setName] = useState('');
  const [consent, setConsent] = useState(false);
  const [recording, setRecording] = useState<'idle' | 'permission' | 'recording' | 'checking'>('idle');
  const [saving, setSaving] = useState(false);
  const [starting, setStarting] = useState(false);
  const [engineError, setEngineError] = useState('');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState<Voice | null>(null);
  const active = useRef<AbortController | null>(null);
  const stop = useRef<(() => void) | null>(null);

  const refreshInputs = useCallback(async (signal: AbortSignal) => {
    try {
      const devices = await navigator.mediaDevices?.enumerateDevices();
      if (!signal.aborted) setInputs(devices?.filter(device => device.kind === 'audioinput') ?? null);
    } catch {
      if (!signal.aborted) setInputs(null);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const refresh = () => void refreshInputs(controller.signal);
    const media = navigator.mediaDevices;
    refresh();
    media?.addEventListener('devicechange', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      controller.abort();
      media?.removeEventListener('devicechange', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [refreshInputs]);

  useEffect(() => {
    const controller = new AbortController();
    let timer = 0;
    const poll = async () => {
      try {
        const next: LabStatus = await (await localRequest('/voice-lab/status', {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(2500)]),
        })).json();
        if (!controller.signal.aborted) setStatus(next);
      } catch {
        if (!controller.signal.aborted) setStatus(null);
      } finally {
        if (!controller.signal.aborted) timer = window.setTimeout(poll, 1800);
      }
    };
    void poll();
    return () => { controller.abort(); window.clearTimeout(timer); active.current?.abort(); };
  }, []);

  const phrases = status?.phrases[language] ?? [];
  const complete = clips.filter(Boolean).length;
  const isRecording = recording !== 'idle';
  const busy = isRecording || detecting;
  const microphones = inputs?.filter(device => device.deviceId && device.deviceId !== 'default' && device.deviceId !== 'communications') ?? [];
  const showDiscovery = !inputs?.some(device => device.label) && Boolean(navigator.mediaDevices?.getUserMedia);
  const microphoneMissing = Boolean(microphone) && !microphones.some(device => device.deviceId === microphone);
  const voices = currentVoices(s);
  const selectedVoice = voices.find(voice => voice.engine === 'personal' && keyFor(voice) === s.voiceIds[language])
    ?? voices.find(voice => voice.engine === 'personal' && keyFor(voice) === s.voiceIds[s.language]);
  const needsPreload = Boolean(selectedVoice && !status?.preparedVoices?.includes(selectedVoice.id));
  const cudaPackage = status?.cudaPackage;

  const discoverMicrophones = async () => {
    if (active.current || !navigator.mediaDevices?.getUserMedia) return;
    const controller = new AbortController();
    active.current = controller;
    setDeviceError('');
    setDetecting(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      const release = () => stream.getTracks().forEach(track => track.stop());
      controller.signal.addEventListener('abort', release, { once: true });
      try {
        controller.signal.throwIfAborted();
        await refreshInputs(controller.signal);
      } finally {
        controller.signal.removeEventListener('abort', release);
        release();
      }
    } catch (reason) {
      if (!controller.signal.aborted) setDeviceError(reason instanceof DOMException && reason.name === 'NotAllowedError'
        ? 'voice_lab_permission' : 'voice_lab_mic');
    } finally {
      active.current = null;
      if (!controller.signal.aborted) setDetecting(false);
    }
  };
  const engineAction = async (action: 'model' | 'warm' | 'device' | 'acceleration', device?: VoiceDevice) => {
    setEngineError(''); setStarting(true);
    const payload = device ? { device } : action === 'warm' && selectedVoice ? { voice: selectedVoice.id } : undefined;
    try { setStatus(await postLocal<LabStatus>('/voice-lab/' + action, payload, AbortSignal.timeout(70_000))); }
    catch (reason) { setEngineError(reason instanceof Error ? reason.message : 'voice_lab_setup'); }
    finally { setStarting(false); }
  };
  const record = async () => {
    if (active.current || microphoneMissing || !phrases[index]) return;
    setError(''); setDeviceError(''); setSaved(null);
    const controller = new AbortController();
    active.current = controller;
    setRecording('permission');
    try {
      const blob = await capture(microphone, controller.signal, stopRecording => {
        stop.current = stopRecording;
        setRecording('recording');
        void refreshInputs(controller.signal);
      });
      setRecording('checking');
      const pcm = await pcmClip(blob);
      controller.signal.throwIfAborted();
      const next = clips.map((clip, position) => position === index ? pcm : clip);
      setClips(next);
      const remaining = next.findIndex(clip => !clip);
      if (remaining !== -1) setIndex(remaining);
    } catch (reason) {
      if (!controller.signal.aborted) {
        const missing = microphone && reason instanceof DOMException &&
          ['NotFoundError', 'OverconstrainedError'].includes(reason.name);
        if (missing) await refreshInputs(controller.signal);
        if (!controller.signal.aborted) setError(missing ? 'voice_lab_mic_missing' : reason instanceof DOMException && reason.name === 'NotAllowedError' ? 'voice_lab_permission' :
          reason instanceof DOMException && reason.name === 'NotReadableError' ? 'voice_lab_mic_unreadable' :
          reason instanceof Error && reason.message.startsWith('recording_') ? reason.message : 'voice_lab_mic');
      }
    } finally {
      if (active.current === controller) {
        active.current = null;
        stop.current = null;
        if (!controller.signal.aborted) setRecording('idle');
      }
    }
  };
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!status?.installed || !consent || !name.trim() || complete !== clips.length || busy) return;
    setError(''); setSaving(true);
    try {
      const voice = await postLocal<Voice>('/voice-lab/profiles', { name: name.trim(), language, clips, consent },
        AbortSignal.timeout(12_000));
      setSaved(voice);
      setClips([null, null, null]); setIndex(0); setName(''); setConsent(false);
      await refreshVoiceCatalog();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'request_failed');
    } finally { setSaving(false); }
  };

  return <>
    <PageTitle title={t('Graba tu propia voz', 'Record your own voice')}
      description={t('Lee tres frases con tu micrófono para crear una voz que pueda leer tu chat.', 'Read three phrases into your microphone to create a voice that can read your chat.')} />
    <div className="voice-lab-grid">
      <form className="panel lab-recorder" onSubmit={save} aria-label={t('Grabación de voz', 'Voice recording')}>
        {saved ? <>
          <h2>{t('Tu voz está lista', 'Your voice is ready')}</h2>
          <p>{saved.name} · {displayLanguage(saved.language, s.language)}</p>
          <div className="lab-actions">
            <button type="button" className="button secondary" disabled={s.muted || s.state !== 'idle'}
              onClick={() => s.preview({ title: saved.name, text: saved.language === 'es' ? 'Hola, así suena mi voz en StreamVox.' : 'Hello, this is how my voice sounds in StreamVox.', voice: saved, language: saved.language, sample: true })}>
              <AudioLines size={18} />{t('Escuchar mi voz', 'Listen to my voice')}
            </button>
            <button type="button" className="button primary" onClick={() => s.prefs({
              voiceMode: 'fixed', voiceIds: { ...s.voiceIds, [saved.language]: keyFor(saved) },
            })} aria-pressed={s.voiceMode === 'fixed' && s.voiceIds[saved.language] === keyFor(saved)}>
              {s.voiceMode === 'fixed' && s.voiceIds[saved.language] === keyFor(saved) ? t('En uso para el chat', 'In use for chat') : t('Usar voz en el chat', 'Use voice in chat')}
            </button>
          </div>
          {s.state === 'loading' && s.track?.sample && s.track.voice?.id === saved.id &&
            <p className="hint" role="status">{t('Generando tu muestra. La primera puede tardar mientras se carga el motor.', 'Generating your sample. The first one can take longer while the engine loads.')}</p>}
          <button type="button" className="button secondary lab-new" onClick={() => setSaved(null)}>{t('Grabar otra voz', 'Record another voice')}</button>
        </> : <>
          <div className="lab-inputs">
            <label>{t('Idioma de la grabación', 'Recording language')}
              <select value={language} disabled={busy || complete > 0 || saving} onChange={event => {
                setLanguage(event.target.value === 'en' ? 'en' : 'es'); setIndex(0);
              }}>
                <option value="es">{t('Español', 'Spanish')}</option><option value="en">{t('Inglés', 'English')}</option>
              </select>
            </label>
            <div className="lab-microphone">
              <label>{t('Micrófono', 'Microphone')}
                <select value={microphone} disabled={busy || saving} onChange={event => {
                  setMicrophone(event.target.value);
                  setError('');
                  setDeviceError('');
                }} aria-describedby={microphoneMissing ? 'lab-mic-missing' : undefined}>
                  <option value="">{t('Predeterminado del sistema', 'System default')}</option>
                  {microphoneMissing && <option value={microphone} disabled>{t('Micrófono no disponible', 'Microphone unavailable')}</option>}
                  {microphones.map((device, index) => <option key={device.deviceId} value={device.deviceId}>
                    {device.label || t('Micrófono ', 'Microphone ') + (index + 1)}
                  </option>)}
                </select>
              </label>
              {showDiscovery && <button type="button" className="button secondary small-button" disabled={busy || saving}
                onClick={() => void discoverMicrophones()}>
                {detecting ? t('Buscando micrófonos…', 'Finding microphones…') : t('Mostrar micrófonos', 'Show microphones')}
              </button>}
              {microphoneMissing && <p className="hint" role="status" id="lab-mic-missing">{errorText('voice_lab_mic_missing', t)}</p>}
              {deviceError && <p className="form-error" role="alert">{errorText(deviceError, t)}</p>}
            </div>
          </div>
          {phrases.length > 0 && <>
            <div className="lab-phrase">
              <div className="lab-steps" aria-label={t('Frases', 'Phrases')}>
                {phrases.map((_, position) => <button type="button" key={position} className="button secondary small-button"
                  aria-pressed={position === index} disabled={busy || saving} onClick={() => { setIndex(position); setError(''); }}>
                  {clips[position] && <Check size={14} aria-hidden="true" />}{t('Frase ', 'Phrase ')}{position + 1}
                </button>)}
              </div>
              <p className="lab-prompt" aria-live="polite">{phrases[index]}</p>
              <div className="lab-actions">
                {recording === 'recording' ? <button type="button" className="button primary" onClick={() => stop.current?.()}>
                  <Square size={16} />{t('Detener grabación', 'Stop recording')}
                </button> : <button type="button" className="button primary" disabled={busy || microphoneMissing || saving}
                  onClick={() => void record()}><Mic size={17} />{clips[index] ? t('Volver a grabar', 'Record again') : t('Grabar frase', 'Record phrase')}</button>}
                <span className="hint" role="status">{recording === 'permission' ? t('Esperando permiso del micrófono…', 'Waiting for microphone permission…') :
                  recording === 'recording' ? t('Grabando hasta 9 segundos', 'Recording up to 9 seconds') :
                  recording === 'checking' ? t('Revisando el nivel de audio…', 'Checking audio level…') :
                  t(`${complete} de ${phrases.length} grabadas`, `${complete} of ${phrases.length} recorded`)}</span>
              </div>
            </div>
            <label>{t('Nombre de tu voz', 'Voice name')}<input value={name} maxLength={48} required disabled={saving}
              onChange={event => setName(event.target.value)} placeholder={t('Mi voz', 'My voice')} /></label>
            <label className="checkbox"><input type="checkbox" checked={consent} disabled={saving} onChange={event => setConsent(event.target.checked)} />
              {t('Estoy grabando mi propia voz.', 'I am recording my own voice.')}</label>
            <div className="lab-actions">
              <button type="submit" className="button primary" disabled={!status?.installed || complete !== clips.length || !name.trim() || !consent || saving || busy}>
                {saving ? t('Guardando…', 'Saving…') : t('Guardar mi voz', 'Save my voice')}</button>
              {complete > 0 && <button className="button secondary" type="button" disabled={saving || busy}
                onClick={() => { setClips([null, null, null]); setIndex(0); setError(''); }}>{t('Reiniciar grabación', 'Reset recording')}</button>}
            </div>
          </>}
        </>}
        {error && !(error === 'voice_lab_mic_missing' && microphoneMissing) && <p role="alert" className="form-error">{errorText(error.replace(/_([1-3])$/, ''), t)}
          {/_([1-3])$/.test(error) && ' · ' + t('Frase ', 'Phrase ') + error.slice(-1)}</p>}
      </form>
      <aside className="panel lab-engine" aria-labelledby="lab-engine-title">
        <h2 id="lab-engine-title">{t('Motor de voz local', 'Local voice engine')}</h2>
        <p>{t('Qwen3‑TTS sintetiza tu voz en esta PC. Las grabaciones se guardan aquí cuando creas tu voz.', 'Qwen3-TTS synthesizes your voice on this PC. Recordings are saved here when you create your voice.')}</p>
        <p role="status" className="hint">{!status ? t('Esperando el servicio local de StreamVox.', 'Waiting for the StreamVox local service.') :
          status.stage === 'warming' ? t('Preparando el motor de voz…', 'Preparing the voice engine…') :
          status.installed && status.warm && selectedVoice && !needsPreload ? t(selectedVoice.name + ' está lista', selectedVoice.name + ' is ready') :
          status.installed && status.warm ? t('Modelo cargado', 'Model loaded') :
          status.installed ? t('Motor instalado. Puedes cargar el modelo antes del directo.', 'Engine installed. You can load the model before going live.') :
          status.stage === 'dependencies' ? t('Instalando las dependencias…', 'Installing dependencies…') :
          status.stage === 'model' ? t('Descargando y cargando el modelo…', 'Downloading and loading the model…') :
          t('La primera preparación descarga varios GB de modelo y dependencias.', 'The first setup downloads several GB of model files and dependencies.')}</p>
        {status && !status.installed && <button type="button" className="button secondary" disabled={starting || status.stage !== 'idle'}
          onClick={() => void engineAction('model')}><Download size={17} />{t('Preparar motor', 'Prepare engine')}</button>}
        {cudaPackage?.available && !status?.cudaGraphsRuntime && <div className="lab-acceleration">
          <button type="button" className="button secondary" disabled={starting || cudaPackage.stage !== 'idle'}
            onClick={() => void engineAction('acceleration')}><Download size={17} />
            {cudaPackage.error ? t('Reintentar descarga NVIDIA', 'Retry NVIDIA download') : t('Descargar aceleración NVIDIA', 'Download NVIDIA acceleration')}
          </button>
          <p className="hint" role="status">{cudaPackage.stage === 'downloading' ? t('Descargando e instalando los componentes…', 'Downloading and installing components…')
            : cudaPackage.stage === 'verifying' ? t('Comprobando CUDA…', 'Checking CUDA…')
            : t('Descarga opcional de varios GB. Usa el mismo modelo de voz.', 'Optional download of several GB. It uses the same voice model.')}</p>
        </div>}
        {status?.installed && <>
          <label>{t('Procesador de voces propias', 'Personal voice processor')}
            <select value={status.device ?? 'cpu'} disabled={starting || status.stage !== 'idle' || s.state !== 'idle'} onChange={event =>
              void engineAction('device', event.target.value as VoiceDevice)}>
              <option value="cpu">{t('CPU · calidad FP32', 'CPU · FP32 quality')}</option>
              <option value="cuda" disabled={!status.cudaRuntime}>{t('NVIDIA CUDA · FP32 experimental', 'NVIDIA CUDA · experimental FP32')}</option>
              {status.cudaGraphsRuntime && <option value="cuda-graphs">{t('NVIDIA CUDA · rápido (experimental)', 'NVIDIA CUDA · fast (experimental)')}</option>}
            </select>
          </label>
          {status.device !== 'cpu' && status.gpu?.name && <p className="hint">{status.gpu.name}</p>}
          {!status.cudaRuntime && !cudaPackage?.available && <p className="hint">{t('El paquete rápido requiere una GPU NVIDIA compatible.', 'The acceleration package requires a compatible NVIDIA GPU.')}</p>}
          {(!status.warm || needsPreload) && <button type="button" className="button secondary" disabled={starting || status.stage !== 'idle' || s.state !== 'idle'}
            onClick={() => void engineAction('warm')}>{selectedVoice ? t('Preparar ' + selectedVoice.name, 'Prepare ' + selectedVoice.name) : t('Cargar modelo', 'Load model')}</button>}
        </>}
        {(engineError || status?.deviceError || status?.error || cudaPackage?.error) && <p className="form-error" role="alert">
          {errorText(engineError || status?.deviceError || status?.error || cudaPackage?.error || '', t)}</p>}
      </aside>
    </div>
  </>;
}
