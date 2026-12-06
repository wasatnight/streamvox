import type { EngineId, Playback, TTSEngine, Voice } from '../types';

import { localRequest as request } from './local-api';
import { overlayPlayback } from './obs';
const origin = 'https://huggingface.co/hexgrad/Kokoro-82M/blob/main/VOICES.md';
const catalog = [
  ['ef_dora', 'Dora', 'es', 'es'], ['em_alex', 'Alex', 'es', 'es'], ['em_santa', 'Santa', 'es', 'es'],
  ['af_bella', 'Bella', 'en', 'en-US'], ['am_michael', 'Michael', 'en', 'en-US'], ['bf_emma', 'Emma', 'en', 'en-GB'],
] as const;

export function kokoroVoices(installed: boolean): Voice[] {
  return catalog.map(([id, name, language, locale]) => ({
    id, name, language, locale, installed, engine: 'kokoro', license: 'Apache-2.0', origin, commercial: 'per-license',
  }));
}

function localVoices() {
  return window.speechSynthesis?.getVoices().filter(voice => voice.localService && /^[a-z]{2,8}(?:-|$)/i.test(voice.lang)) ?? [];
}
export function browserVoices(): Voice[] {
  return localVoices().map(voice => ({
    id: voice.voiceURI, name: voice.name, language: voice.lang.toLowerCase().split('-')[0],
    locale: voice.lang, installed: true, engine: 'browser', license: null, origin: 'Web Speech API', commercial: 'unknown',
  }));
}

export type ModelDownload = { downloading: boolean; received: number; total: number; error: string | null };
export type ModelStatus = ModelDownload & {
  installed: boolean; fast?: ModelDownload & { installed: boolean };
  piperAvailable?: boolean; piperJob?: ModelDownload & { id: string };
  azureConfigured?: boolean;
};
export const model = {
  async status(): Promise<ModelStatus> { return (await request('/status')).json(); },
  async install() { await request('/model', { method: 'POST' }); },
  async remove() { await request('/model', { method: 'DELETE' }); },
  async installFast() { await request('/model/fast', { method: 'POST' }); },
};

let context: AudioContext | undefined;
let analyser: AnalyserNode | undefined;
export const audioMeter = () => analyser;

function completion() {
  let settle = () => {};
  const done = new Promise<void>(resolve => { settle = resolve; });
  return { done, settle };
}

const browser: TTSEngine = {
  async start({ text, synthesisText, voice, speed, volume }, signal) {
    signal.throwIfAborted();
    const native = localVoices().find(item => item.voiceURI === voice.id);
    if (!native) throw Error('voice_unavailable');
    const speech = window.speechSynthesis;
    const utterance = new SpeechSynthesisUtterance(synthesisText ?? text);
    utterance.voice = native;
    utterance.lang = native.lang;
    utterance.volume = Math.min(1, volume);
    utterance.rate = speed;
    let ended = false;
    let cleanup = () => {};
    const done = new Promise<void>((resolve, reject) => {
      const finish = () => { ended = true; cleanup(); window.clearTimeout(timeout); };
      const stop = () => { finish(); speech.cancel(); resolve(); };
      const timeout = window.setTimeout(() => { stop(); }, 120_000);
      cleanup = () => signal.removeEventListener('abort', stop);
      signal.addEventListener('abort', stop, { once: true });
      utterance.onend = () => { finish(); resolve(); };
      utterance.onerror = event => {
        finish();
        if (signal.aborted || event.error === 'canceled' || event.error === 'interrupted') resolve();
        else reject(Error('speech_failed'));
      };
      if (speech.paused) speech.resume();
      speech.speak(utterance);
    });
    return {
      done, pause: () => speech.pause(), resume: () => speech.resume(),
      stop: () => { if (!ended) speech.cancel(); },
      setVolume: () => {},
    };
  },
};

export function unlockAudio() {
  if (!context) context = new AudioContext();
  if (context.state === 'suspended') void context.resume().catch(() => {});
}

// Bound compressor overshoot while leaving normal speech levels linear.
const voiceCeilingCurve = Float32Array.from({ length: 4097 }, (_, index) => {
  const sample = index / 2048 - 1;
  const threshold = 10 ** (-3 / 20);
  const range = 10 ** (-1 / 20) - threshold;
  const magnitude = Math.abs(sample);
  if (magnitude <= threshold) return sample;
  return Math.sign(sample) * (threshold + range * Math.tanh((magnitude - threshold) / range));
});

const localSpeech: TTSEngine = {
  async start({ text, synthesisText, voice, speed, volume, sink, output, title, source, sample, platform, authorColor }, signal) {
    const clip = output === 'obs' ? crypto.randomUUID() : undefined;
    if (!clip) unlockAudio();
    const requested = performance.now();
    const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(voice.engine === 'personal' ? 185_000 : 60_000)]);
    const fetchSpeech = () => request('/speech' + (clip ? '?clip=' + clip : ''), {
      method: 'POST', body: JSON.stringify({ text: synthesisText ?? text, voice: voice.id, speed, engine: voice.engine, sample: Boolean(sample), speaker: voice.speaker ?? 0 }),
      headers: { 'Content-Type': 'application/json' }, signal: requestSignal,
    });
    // A skipped personal clip may still be releasing its worker on the service.
    const response = await fetchSpeech().catch(async (error: unknown) => {
      if (voice.engine !== 'personal' || !(error instanceof Error) || error.message !== 'busy') throw error;
      await new Promise<void>(resolve => setTimeout(resolve, 350));
      requestSignal.throwIfAborted();
      return fetchSpeech();
    });
    signal.throwIfAborted();
    const times = new Map(Array.from((response.headers.get('Server-Timing') ?? '').matchAll(/(synthesis|startup|load|prompt|generate|cache);dur=(\d+(?:\.\d+)?)/g),
      ([, name, value]) => [name, Number(value)]));
    const timing: NonNullable<Playback['timing']> = { request: performance.now() - requested, engine: times.get('synthesis'),
      startup: times.get('startup'), load: times.get('load'), prompt: times.get('prompt'), generate: times.get('generate'), cached: times.has('cache') };
    if (clip) return { ...overlayPlayback({ id: clip, route: 'obs', title, text, source, gain: volume, platform, authorColor }, signal), timing };
    const wav = await response.arrayBuffer();
    signal.throwIfAborted();
    timing.request = performance.now() - requested;
    const audioContext = context! as AudioContext & { setSinkId?(deviceId: string): Promise<void> };
    const decoding = performance.now();
    const buffer = await audioContext.decodeAudioData(wav);
    timing.decode = performance.now() - decoding;
    signal.throwIfAborted();
    if (typeof audioContext.setSinkId === 'function') await audioContext.setSinkId(sink);
    signal.throwIfAborted();

    const meter = audioContext.createAnalyser();
    meter.fftSize = 256;
    const gain = audioContext.createGain();
    gain.gain.value = volume;
    const limiter = audioContext.createDynamicsCompressor();
    limiter.threshold.value = -3;
    limiter.knee.value = 4;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.1;
    const peakGuard = audioContext.createWaveShaper();
    peakGuard.curve = voiceCeilingCurve;
    gain.connect(limiter).connect(peakGuard).connect(meter);
    meter.connect(audioContext.destination);
    analyser = meter;
    const { done, settle } = completion();
    let node: AudioBufferSourceNode | undefined;
    let elapsed = 0;
    let started = 0;
    let closed = false;
    const detach = () => {
      if (!node) return;
      node.onended = null;
      node.stop();
      node.disconnect();
      node = undefined;
    };
    const stop = () => {
      if (closed) return;
      closed = true;
      detach();
      gain.disconnect();
      limiter.disconnect();
      peakGuard.disconnect();
      meter.disconnect();
      if (analyser === meter) analyser = undefined;
      signal.removeEventListener('abort', stop);
      settle();
    };
    const resume = () => {
      if (node || closed) return;
      if (elapsed >= buffer.duration) { stop(); return; }
      node = audioContext.createBufferSource();
      node.buffer = buffer;
      node.connect(gain);
      node.onended = stop;
      started = audioContext.currentTime;
      node.start(0, elapsed);
    };
    signal.addEventListener('abort', stop, { once: true });
    resume();
    return {
      done, stop, resume, timing,
      pause: () => {
        if (!node) return;
        elapsed += audioContext.currentTime - started;
        detach();
      },
      setVolume: value => { gain.gain.setTargetAtTime(value, audioContext.currentTime, 0.015); },
    };
  },
};
export const engines: Record<EngineId, TTSEngine> = {
  browser, kokoro: localSpeech, piper: localSpeech, 'api-local': localSpeech, azure: localSpeech, personal: localSpeech,
};
