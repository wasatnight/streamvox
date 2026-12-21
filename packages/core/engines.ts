import type { EngineId, Playback, PreparedSpeech, SpeechRequest, TTSEngine, Voice } from '../types';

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
  async start({ text, synthesisText, voice, speed, volume, muted = false }, signal) {
    signal.throwIfAborted();
    const native = localVoices().find(item => item.voiceURI === voice.id);
    if (!native) throw Error('voice_unavailable');
    const speech = window.speechSynthesis;
    const utterance = new SpeechSynthesisUtterance(synthesisText ?? text);
    utterance.voice = native;
    utterance.lang = native.lang;
    utterance.volume = muted ? 0 : Math.min(1, volume);
    utterance.rate = speed;
    let ended = false;
    let paused = false;
    let channelMuted = muted;
    const silentUtterance = muted;
    const sync = () => {
      if (ended) return;
      if (paused || (channelMuted && !silentUtterance)) speech.pause();
      else if (speech.paused) speech.resume();
    };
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
      done, pause: () => { paused = true; sync(); }, resume: () => { paused = false; sync(); },
      setMuted: value => { channelMuted = value; sync(); },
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

type SynthesisRequest = Pick<SpeechRequest, 'text' | 'synthesisText' | 'voice' | 'speed' | 'sample' | 'output'>;

async function fetchSpeech({ text, synthesisText, voice, speed, sample }: SynthesisRequest, signal: AbortSignal, clip?: string, prefetch = false) {
  const requested = performance.now();
  const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(voice.engine === 'personal' ? 185_000 : 60_000)]);
  const send = () => request('/speech' + (clip ? '?clip=' + clip : prefetch ? '?prefetch=true' : ''), {
    method: 'POST', body: JSON.stringify({ text: synthesisText ?? text, voice: voice.id, speed, engine: voice.engine, sample: Boolean(sample), speaker: voice.speaker ?? 0 }),
    headers: { 'Content-Type': 'application/json' }, signal: requestSignal,
  });
  // A cancelled request can still be releasing its inference worker.
  let response: Response | undefined;
  for (const delay of [250, 500, 1000, 0]) {
    try { response = await send(); break; }
    catch (error) {
      if (!delay || prefetch || !(error instanceof Error) || error.message !== 'busy' || !canPrepareSpeech(voice)) throw error;
      await new Promise<void>(resolve => setTimeout(resolve, delay));
      requestSignal.throwIfAborted();
    }
  }
  signal.throwIfAborted();
  if (!response) throw Error('speech_failed');
  const times = new Map(Array.from((response.headers.get('Server-Timing') ?? '').matchAll(/(synthesis|startup|load|prompt|generate|cache);dur=(\d+(?:\.\d+)?)/g),
    ([, name, value]) => [name, Number(value)]));
  const timing: NonNullable<Playback['timing']> = { request: performance.now() - requested, engine: times.get('synthesis'),
    startup: times.get('startup'), load: times.get('load'), prompt: times.get('prompt'), generate: times.get('generate'), cached: times.has('cache') };
  if (clip) return { timing };
  const wav = await response.arrayBuffer();
  signal.throwIfAborted();
  timing.request = performance.now() - requested;
  return { timing, wav };
}

async function decodeSpeech(wav: ArrayBuffer, timing: PreparedSpeech['timing'], signal: AbortSignal) {
  const decoding = performance.now();
  const audio = await context!.decodeAudioData(wav);
  timing.decode = performance.now() - decoding;
  signal.throwIfAborted();
  return audio;
}

export function canPrepareSpeech(voice: Voice) {
  return voice.engine === 'kokoro' || voice.engine === 'piper' || voice.engine === 'personal' || voice.engine === 'character';
}

export async function prepareSpeech(input: SynthesisRequest, signal: AbortSignal): Promise<PreparedSpeech> {
  const { timing, wav } = await fetchSpeech(input, signal, undefined, true);
  if (!wav?.byteLength || wav.byteLength > 16 * 1024 * 1024) throw Error('speech_failed');
  return { timing, audio: input.output === 'obs' ? wav : await decodeSpeech(wav, timing, signal) };
}

const localSpeech: TTSEngine = {
  async start(input, signal, prepared) {
    const { text, sink, output, title, source, platform, authorColor } = input;
    let { volume, muted = false } = input;
    if (output === 'obs') {
      const clip = crypto.randomUUID();
      const stage = async () => {
        if (prepared?.audio instanceof ArrayBuffer) {
          try {
            await request('/obs/stage/' + clip, {
              method: 'POST', body: prepared.audio, headers: { 'Content-Type': 'audio/wav' },
              signal: AbortSignal.any([signal, AbortSignal.timeout(4000)]),
            });
            return { ...prepared.timing, prepared: true };
          } catch { signal.throwIfAborted(); }
        }
        return (await fetchSpeech(input, signal, clip)).timing;
      };
      const timing = await stage();
      signal.throwIfAborted();
      return { ...overlayPlayback({ id: clip, route: 'obs', title, text, source, gain: volume, platform, authorColor }, signal, undefined, muted), timing };
    }
    unlockAudio();
    let buffer: AudioBuffer;
    let timing: PreparedSpeech['timing'];
    if (prepared?.audio instanceof AudioBuffer) {
      buffer = prepared.audio;
      timing = { ...prepared.timing, prepared: true };
    } else {
      const speech = await fetchSpeech(input, signal);
      if (!speech.wav?.byteLength) throw Error('speech_failed');
      timing = speech.timing;
      buffer = await decodeSpeech(speech.wav, timing, signal);
    }
    const audioContext = context! as AudioContext & { setSinkId?(deviceId: string): Promise<void> };
    signal.throwIfAborted();
    if (typeof audioContext.setSinkId === 'function') await audioContext.setSinkId(sink);
    signal.throwIfAborted();

    const meter = audioContext.createAnalyser();
    meter.fftSize = 256;
    const gain = audioContext.createGain();
    gain.gain.value = muted ? 0 : volume;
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
      setVolume: value => {
        volume = value;
        gain.gain.setTargetAtTime(muted ? 0 : volume, audioContext.currentTime, 0.015);
      },
      setMuted: value => {
        muted = value;
        gain.gain.setTargetAtTime(muted ? 0 : volume, audioContext.currentTime, 0.01);
      },
    };
  },
};
export const engines: Record<EngineId, TTSEngine> = {
  browser, kokoro: localSpeech, piper: localSpeech, 'api-local': localSpeech, azure: localSpeech, personal: localSpeech, character: localSpeech,
};
