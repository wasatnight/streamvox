import type { OutputRoute, Platform, Playback } from '../types';
import { localRequest, postLocal } from './local-api';

export type ObsStatus = {
  enabled: boolean; attached: boolean;
  feedback: { state: 'idle' | 'playing' | 'paused' | 'ended' | 'error'; peak: number; wave: number[] } | null;
};
export const obs = {
  async status(): Promise<ObsStatus> { return (await localRequest('/obs/status')).json(); },
  link: (rotate = false) => postLocal<{ url: string }>('/obs/link?rotate=' + rotate),
};
type Item = {
  id: string; route: OutputRoute; state: 'playing' | 'paused' | 'stopped';
  title: string; text: string; source: string; gain: number; wave: number[]; platform?: Platform; authorColor?: string;
};
let feedback: ObsStatus['feedback'] = null;
export const remoteSignal = () => feedback;

export function overlayPlayback(initial: Omit<Item, 'state' | 'wave'>, signal: AbortSignal, readWave?: () => number[], muted = false): Playback {
  let volume = initial.gain;
  const item: Item = { ...initial, gain: muted ? 0 : volume, state: 'playing', wave: [] };
  let timer: ReturnType<typeof setTimeout>;
  let closed = false;
  let writing = false;
  const created = performance.now();
  let started = false;
  let settled: () => void;
  let failed: (reason: Error) => void;
  const done = new Promise<void>((resolve, reject) => { settled = resolve; failed = reject; });
  let confirmStart: (at: number | null) => void;
  const startedAt = item.route === 'obs' ? new Promise<number | null>(resolve => { confirmStart = resolve; }) : undefined;
  const close = (error?: Error) => {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
    confirmStart?.(null);
    if (item.route === 'obs') feedback = null;
    if (!writing) sendStop();
    if (error) failed(error);
    else settled();
  };

  function sendStop() {
    const stopped: Item = { ...item, state: 'stopped', wave: [] };
    void postLocal('/obs/playback', stopped).catch(() => {});
  }
  function stop() { close(); }

  const tick = async () => {
    if (closed || writing) return;
    clearTimeout(timer);
    writing = true;
    const wave = item.state === 'playing' ? readWave?.() ?? [] : [];
    try {
      const result = await postLocal<ObsStatus>('/obs/playback', { ...item, wave });
      if (closed) return;
      if (item.route === 'obs') {
        feedback = result.feedback;
        if (feedback?.state === 'playing' || feedback?.state === 'paused') started = true;
        if (feedback?.state === 'playing') confirmStart(performance.now());
        if (feedback?.state === 'ended') close();
        else if (feedback?.state === 'error' || (!started && performance.now() - created > 6000)) close(Error('obs_playback'));
      }
    } catch (error) {
      if (item.route === 'obs') close(error instanceof Error ? error : Error('obs_unavailable'));
    } finally {
      writing = false;
      if (closed) sendStop();
      else timer = setTimeout(tick, 160);
    }
  };
  if (signal.aborted) close();
  else {
    signal.addEventListener('abort', stop, { once: true });
    void tick();
  }
  return {
    done, stop, startedAt,
    pause: () => { item.state = 'paused'; void tick(); },
    resume: () => { item.state = 'playing'; void tick(); },
    setVolume: gain => { volume = gain; item.gain = muted ? 0 : volume; },
    setMuted: value => { muted = value; item.gain = muted ? 0 : volume; void tick(); },
  };
}
