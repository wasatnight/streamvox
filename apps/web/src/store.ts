import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { Simulator } from '../../../packages/connectors';
import type { SimulatorMode } from '../../../packages/connectors';
import { announceAuthor, defaultRules, enqueue, fresh, Moderator } from '../../../packages/core/moderation';
import type { QueueItem, Reason, Rules } from '../../../packages/core/moderation';
import { browserVoices, canPrepareSpeech, engines, prepareSpeech, unlockAudio } from '../../../packages/core/engines';
import type { ModelStatus } from '../../../packages/core/engines';
import { findVoice, selectVoice, VoiceRotation, voiceKey } from '../../../packages/core/voice-routing';
import type { VoiceMode, VoiceRoute } from '../../../packages/core/voice-routing';
import { ChatAuthorColors, chatAuthorColor } from '../../../packages/core/chat-author';
import { overlayPlayback } from '../../../packages/core/obs';
import { canUseInChat, supportsObs, voiceCatalog } from '../../../packages/core/voice-catalog';
import { elevenLive } from '../../../packages/core/elevenlabs';
import type { ElevenAuthorization, ElevenVoice } from '../../../packages/core/elevenlabs';
import type { ObsStatus } from '../../../packages/core/obs';
import type { TwitchConnection } from '../../../packages/connectors/twitch';
import type { KickConnection } from '../../../packages/connectors/kick';
import type { TikTokActivity, TikTokConnection } from '../../../packages/connectors/tiktok';
import { audioMeter } from '../../../packages/core/engines';
import type { ChatMessage, EngineId, Language, OutputRoute, Platform, Playback, PreparedSpeech, Voice } from '../../../packages/types';

type HistoryItem = { message: ChatMessage | TikTokActivity; authorColor: string; reason?: Reason; speech?: string };
type Profile = {
  name: string; rules: Rules; voiceIds: Record<string, string>; routes: VoiceRoute[]; speed: number; volume: number;
  obsVolume?: number; desktopMuted?: boolean; obsMuted?: boolean; voiceMode?: VoiceMode; readUserName?: boolean;
};
type Preferences = {
  language: Language; rules: Rules; favorites: string[]; voiceIds: Record<string, string>;
  speed: number; volume: number; limit: number; expiry: number; priority: boolean; compact: boolean; voiceMode: VoiceMode; readUserName: boolean;
  profiles: Profile[]; sink: string; routes: VoiceRoute[]; output: OutputRoute; obsVolume: number;
  desktopMuted: boolean; obsMuted: boolean;
  twitchClientId: string; twitchChannel: string; twitchLanguage: string;
  kickLanguage: string;
  tiktokLanguage: string; tiktokExperimental: boolean;
};
type Track = { testChat?: boolean; text: string; title: string; language: string; voice?: Voice; source?: string; sample?: boolean; platform?: Platform; authorColor?: string };
type Status = 'idle' | 'loading' | 'playing' | 'paused';
type ChatEngine = 'configured' | 'piper' | 'elevenlabs';
type Store = Preferences & {
  chat: HistoryItem[]; queue: QueueItem[]; auto: boolean; simulating: boolean; muted: boolean;
  state: Status; track: Track | null; previous: Track | null; engineId: EngineId | null;
  browser: Voice[]; catalog: Voice[] | null; modelStatus: ModelStatus | null; error: string; latency: number | null;
  latencyDetail: (NonNullable<Playback['timing']> & { queue?: number; moderation?: number; obsStart?: number; gap?: number }) | null;
  twitch: Omit<TwitchConnection, 'events' | 'epoch' | 'cursor'> | null;
  kick: Omit<KickConnection, 'events' | 'epoch' | 'cursor'> | null;
  tiktok: Omit<TikTokConnection, 'events' | 'epoch' | 'cursor'> | null;
  obs: Pick<ObsStatus, 'enabled' | 'attached'> | null;
  chatEngine: ChatEngine; elevenVoice: ElevenVoice | null; elevenAuthorization: ElevenAuthorization | null;
  elevenFallback: boolean; elevenNotice: string;
  selectElevenVoice: (voice: ElevenVoice | null) => void; authorizeEleven: (session: ElevenAuthorization) => void;
  setChatEngine: (engine: ChatEngine) => void; setElevenFallback: (enabled: boolean) => void;
  stopEleven: () => void; refreshEleven: (signal?: AbortSignal) => Promise<void>;
  prefs: (partial: Partial<Preferences>) => void; receive: (message: ChatMessage) => void;
  receiveTikTokActivity: (message: TikTokActivity) => void; clearTestChat: () => void;
  remove: (id: string) => void; clear: () => void; expire: () => void; setAuto: (active: boolean) => void;
  simulate: (mode?: SimulatorMode) => void; setMuted: () => void; play: () => void; skip: () => void; repeat: () => void;
  preview: (track: Track) => void; refreshBrowser: () => void; setModel: (status: ModelStatus | null) => void;
  saveProfile: (name: string) => void; loadProfile: (name: string) => void; deleteProfile: (name: string) => void;
};
const moderator = new Moderator();
let testModerator = new Moderator();
const simulator = new Simulator();
const rotation = new VoiceRotation();
const authorColors = new ChatAuthorColors();
type QueueSelection = { item: QueueItem; key: string; text: string; voice?: Voice; commit?: () => void };
type Preparation = { selection: QueueSelection; abort: AbortController; result: Promise<PreparedSpeech | undefined> };
type Session = {
  abort: AbortController; output: OutputRoute; playback?: Playback; mirror?: Playback;
  queued: boolean; confirmed?: boolean; waiting?: Preparation;
};
let active: Session | undefined;

const outputMuted = (state: Preferences, route: OutputRoute) => route === 'obs' ? state.obsMuted : state.desktopMuted;
const outputGain = (state: Preferences, route: OutputRoute) => route === 'obs' ? state.obsVolume : state.volume;

function queueSelection(state: Store, item: QueueItem, previous?: QueueSelection, engine = state.chatEngine): QueueSelection {
  const { user, language } = item.message;
  const text = state.readUserName ? announceAuthor(user, item.text, state.rules.words) : item.text;
  const candidates = currentVoices(state).filter(voice => voice.installed && voice.language === language &&
    canUseInChat(voice) && (engine !== 'piper' || voice.engine === 'piper') && (state.output === 'desktop' || supportsObs(voice)));
  const routes = state.routes.filter(route => route.language === language);
  const fallback = state.voiceIds[language];
  const cloud = engine === 'elevenlabs' ? state.elevenVoice : undefined;
  const key = JSON.stringify([item.message.id, text, state.speed, state.output, state.expiry, state.voiceMode, engine,
    cloud?.id, state.elevenAuthorization?.authorization,
    fallback, routes, candidates.map(voice => [voiceKey(voice), voice.speakerCount])]);
  if (previous?.key === key) return previous;
  if (engine === 'elevenlabs') return { item, key, text, voice: cloud ?? undefined };

  let reserved: ReturnType<VoiceRotation['reserve']>;
  const rotate = state.voiceMode === 'shuffle' ? (voices: Voice[]) => (reserved = rotation.reserve(language, voices))?.voice : undefined;
  const voice = selectVoice(item.message, candidates, routes, fallback, rotate);
  return { item, key, text, voice, commit: reserved?.commit };
}

function queueTrack(item: QueueItem, state: Store, voice?: Voice): Track {
  const { user, language, platform, source } = item.message;
  const sources = { twitch: 'Twitch', kick: 'Kick', tiktok: 'TikTok LIVE', simulator: state.language === 'es' ? 'Simulador' : 'Simulator' };
  return { text: item.text, title: user, language, platform, voice, source: sources[source], testChat: source === 'simulator',
    authorColor: item.authorColor ?? chatAuthorColor(item.message) };
}

export const useStudio = create<Store>()(persist((set, get, api) => {
  let preparation: Preparation | undefined;

  function discardPreparation() {
    preparation?.abort.abort();
    preparation = undefined;
  }

  function reconcilePreparation(state: Store) {
    const waiting = active?.waiting;
    if (waiting && (queueSelection(state, waiting.selection.item, waiting.selection) !== waiting.selection ||
      (state.output === 'obs' && !state.obs?.attached))) waiting.abort.abort();
    if (!preparation && (!active?.queued || !active.confirmed || state.state !== 'playing')) return;
    const now = Date.now();
    const head = state.auto && !state.muted && (state.output === 'desktop' || state.obs?.attached)
      ? state.queue.find(item => item.message.date + state.expiry * 1000 > now) : undefined;
    const remaining = head ? head.message.date + state.expiry * 1000 - now : 0;
    const selection = head && remaining > 0 ? queueSelection(state, head, preparation?.selection) : undefined;
    if (preparation?.selection !== selection) discardPreparation();
    if (preparation || !active?.queued || !active.confirmed || state.state !== 'playing' ||
      !selection?.voice || !canPrepareSpeech(selection.voice)) return;

    const abort = new AbortController();
    const timeout = setTimeout(() => abort.abort(), remaining);
    const result = prepareSpeech({ text: selection.text, voice: selection.voice, speed: state.speed, output: state.output }, abort.signal)
      .catch(() => undefined).finally(() => clearTimeout(timeout));
    preparation = { selection, abort, result };
  }

  api.subscribe((state, previous) => {
    if (state.queue !== previous.queue || state.state !== previous.state || state.auto !== previous.auto ||
      state.muted !== previous.muted || state.speed !== previous.speed || state.output !== previous.output ||
      state.expiry !== previous.expiry || state.readUserName !== previous.readUserName || state.rules.words !== previous.rules.words ||
      state.voiceIds !== previous.voiceIds || state.routes !== previous.routes || state.voiceMode !== previous.voiceMode ||
      state.chatEngine !== previous.chatEngine || state.elevenAuthorization?.authorization !== previous.elevenAuthorization?.authorization ||
      state.catalog !== previous.catalog || state.browser !== previous.browser || state.modelStatus?.installed !== previous.modelStatus?.installed ||
      state.obs?.attached !== previous.obs?.attached) reconcilePreparation(state);
  });

  function stop() {
    const session = active;
    active = undefined;
    session?.abort.abort();
    session?.playback?.stop();
    set({ state: 'idle', track: null, engineId: null });
  }

  async function start(track: Track, selection?: QueueSelection, prefetched?: Preparation, previousEnd?: { at: number; output: OutputRoute }) {
    let state = get();
    if (state.muted || active) return;
    const available = currentVoices(state).filter(voice => voice.installed && canUseInChat(voice) &&
      voice.language === track.language && (state.output === 'desktop' || supportsObs(voice)));
    let voice = track.voice ?? findVoice(available, state.voiceIds[track.language]) ?? available[0];
    if (voice?.engine === 'azure' && (!track.sample || state.output !== 'desktop')) {
      set({ error: 'azure_samples_only' }); return;
    }
    if (voice?.engine === 'elevenlabs' && !track.sample && (!selection || !state.elevenAuthorization)) {
      set({ error: 'elevenlabs_live_consent', auto: false }); return;
    }
    if (!voice?.installed || (state.output === 'obs' && !supportsObs(voice))) {
      set({ error: state.output === 'obs' ? 'obs_voice_required' : 'no_voice', auto: false }); return;
    }
    const session: Session = { abort: new AbortController(), output: state.output, queued: Boolean(selection), waiting: prefetched };
    active = session;
    set({ state: 'loading', track: { ...track, voice }, error: '', engineId: voice.engine });
    const started = performance.now();
    try {
      let prepared: PreparedSpeech | undefined;
      if (prefetched && selection) {
        const cancel = () => prefetched.abort.abort();
        session.abort.signal.addEventListener('abort', cancel, { once: true });
        try { prepared = await prefetched.result; }
        finally { session.abort.signal.removeEventListener('abort', cancel); session.waiting = undefined; }
        if (active !== session) return;
        state = get();
        if (!fresh([selection.item], state.expiry).length) {
          stop();
          if (state.auto) next(previousEnd);
          return;
        }
        const current = queueSelection(state, selection.item, selection);
        if (prefetched.abort.signal.aborted || current !== selection) prepared = undefined;
        selection = current;
        if (!selection.voice) throw Error(state.output === 'obs' ? 'obs_voice_required' : 'no_voice');
        voice = selection.voice;
        track = queueTrack(selection.item, state, voice);
        session.output = state.output;
        set({ track, engineId: voice.engine });
      }
      const synthesisText = selection?.text ?? (track.platform && state.readUserName ? announceAuthor(track.title, track.text, state.rules.words) : undefined);
      selection?.commit?.();
      session.playback = await engines[voice.engine].start({
        text: track.text, voice, speed: state.speed, volume: outputGain(state, session.output),
        muted: outputMuted(state, session.output),
        synthesisText,
        elevenLive: voice.engine === 'elevenlabs' && selection && !track.sample && state.elevenAuthorization ? {
          authorization: state.elevenAuthorization.authorization,
          messageId: JSON.stringify([selection.item.message.source, selection.item.message.id]),
        } : undefined,
        sink: state.sink, output: state.output, title: track.title, source: track.source ?? '', sample: track.sample,
        platform: track.platform, authorColor: track.authorColor,
      }, session.abort.signal, prepared);
      if (active !== session) { session.playback.stop(); return; }
      const latest = get();
      session.playback.setVolume(outputGain(latest, session.output));
      session.playback.setMuted?.(outputMuted(latest, session.output));
      if (state.output === 'desktop' && voice.engine !== 'azure' && get().obs?.attached) {
        const samples = new Float32Array(256);
        session.mirror = overlayPlayback({
          id: crypto.randomUUID(), route: 'desktop', title: track.title, source: track.source ?? '', text: track.text, gain: 0,
          platform: track.platform, authorColor: track.authorColor,
        }, session.abort.signal, () => {
          const meter = audioMeter();
          if (!meter) return [];
          meter.getFloatTimeDomainData(samples);
          return Array.from(samples.filter((_, index) => index % 8 === 0));
        });
      }
      const timing = session.playback.timing;
      session.confirmed = !session.playback.startedAt;
      const queuedItem = selection?.item;
      const gap = previousEnd?.output === session.output ? previousEnd.at : undefined;
      set({
        state: 'playing', latency: voice.engine !== 'browser' ? Math.round(performance.now() - started) : null,
        latencyDetail: timing ? {
          ...timing, queue: queuedItem?.queuedAt === undefined ? undefined : started - queuedItem.queuedAt,
          moderation: queuedItem?.moderationMs, gap: session.confirmed && gap !== undefined ? performance.now() - gap : undefined,
        } : null,
      });
      void session.playback.startedAt?.then(at => {
        if (at === null || active !== session) return;
        session.confirmed = true;
        const detail = get().latencyDetail;
        if (detail) set({ latencyDetail: { ...detail, obsStart: at - started, gap: gap === undefined ? undefined : at - gap } });
        reconcilePreparation(get());
      });
      await session.playback.done;
      if (active !== session) return;
      const ended = performance.now();
      set({ previous: track });
      stop();
      if (get().auto) next({ at: ended, output: session.output });
    } catch (error) {
      if (active !== session) return;
      const queuedItem = selection?.item;
      stop();
      if (voice.engine === 'elevenlabs' && selection && !track.sample) {
        const reason = error instanceof Error ? error.message : 'speech_failed';
        if (reason === 'elevenlabs_live_duplicate') {
          if (get().auto) next(previousEnd);
          return;
        }
        const current = get();
        const piper = current.elevenFallback ? queueSelection(current, selection.item, undefined, 'piper') : undefined;
        const length = reason === 'elevenlabs_live_length';
        set({ elevenNotice: reason });
        if (piper?.voice && fresh([selection.item], current.expiry).length) {
          if (!length) set({ chatEngine: 'piper' });
          void start(queueTrack(selection.item, get(), piper.voice), piper, undefined, previousEnd);
          return;
        }
        if (length) {
          if (get().auto) next(previousEnd);
          return;
        }
        set({ error: reason, auto: false });
        return;
      }
      set(current => ({
        error: error instanceof Error ? error.message : 'speech_failed', auto: false,
        queue: queuedItem && current.queue.length < current.limit
          ? fresh([queuedItem, ...current.queue], current.expiry)
          : current.queue,
      }));
    }
  }

  function next(previousEnd?: { at: number; output: OutputRoute }) {
    if (active || get().muted) return;
    get().expire();
    const [item, ...queue] = get().queue;
    if (!item) return;
    const state = get();
    const selection = queueSelection(state, item, preparation?.selection);
    if (!selection.voice) {
      set({ error: state.output === 'obs' ? 'obs_voice_required' : 'no_voice', auto: false });
      return;
    }
    const prefetched = preparation?.selection === selection ? preparation : undefined;
    if (prefetched) preparation = undefined;
    set({ queue });
    void start(queueTrack(item, state, selection.voice), selection, prefetched, previousEnd);
  }

  return {
    language: 'es', rules: defaultRules, favorites: [], voiceIds: { es: '', en: '' }, voiceMode: 'fixed', readUserName: false,
    speed: 1, volume: 0.85, limit: 20, expiry: 45, priority: true, compact: false, profiles: [], sink: '', routes: [], output: 'desktop', obsVolume: 0.85,
    desktopMuted: false, obsMuted: false,
    twitchClientId: '', twitchChannel: '', twitchLanguage: 'es', twitch: null, obs: null,
    kickLanguage: 'es', kick: null,
    tiktokLanguage: 'es', tiktokExperimental: false, tiktok: null,
    chatEngine: 'configured', elevenVoice: null, elevenAuthorization: null, elevenFallback: false, elevenNotice: '',
    chat: [], queue: [], auto: false, simulating: false, muted: false,
    state: 'idle', track: null, previous: null, engineId: null, browser: [], catalog: null, modelStatus: null, error: '', latency: null, latencyDetail: null,
    prefs(partial) {
      set(partial);
      if (active?.playback) {
        const route = active.output;
        if (partial.volume !== undefined || partial.obsVolume !== undefined) active.playback.setVolume(outputGain(get(), route));
        if (partial.desktopMuted !== undefined || partial.obsMuted !== undefined) active.playback.setMuted?.(outputMuted(get(), route));
      }
    },
    receive(message) {
      const state = get();
      const authorColor = authorColors.assign(message);
      const received = performance.now();
      const decision = (message.source === 'simulator' ? testModerator : moderator).apply(message, state.rules);
      const queuedAt = performance.now();
      const clean = fresh(state.queue, state.expiry);
      const queue = decision.ok ? enqueue(clean, {
        message, text: decision.text, authorColor, queuedAt, moderationMs: queuedAt - received,
      }, state.limit, state.priority && state.chatEngine !== 'elevenlabs') : clean;
      const reason = !decision.ok ? decision.reason : queue ? undefined : 'queueFull';
      set({ queue: queue ?? clean, chat: [...state.chat, { message, authorColor, reason, speech: decision.ok ? decision.text : undefined }].slice(-100) });
      if (state.auto) next();
    },
    receiveTikTokActivity(message) {
      set(state => state.chat.some(item => item.message.id === message.id) ? state : {
        chat: [...state.chat, { message, authorColor: authorColors.assign(message) }].slice(-100),
      });
    },
    clearTestChat() {
      simulator.stop();
      testModerator = new Moderator();
      const { track, previous } = get();
      set(state => ({
        simulating: false,
        chat: state.chat.filter(item => item.message.source !== 'simulator'),
        queue: state.queue.filter(item => item.message.source !== 'simulator'),
        previous: previous?.testChat ? null : previous,
      }));
      if (track?.testChat) {
        stop();
        if (get().auto) next();
      }
    },
    remove: id => set(({ queue }) => ({ queue: queue.filter(item => item.message.id !== id) })),
    clear: () => set({ queue: [] }),
    expire() {
      const { queue, expiry } = get();
      const current = fresh(queue, expiry);
      if (current.length !== queue.length) set({ queue: current });
    },
    setAuto(auto) {
      set({ auto });
      if (auto) { unlockAudio(); next(); }
    },
    selectElevenVoice(voice) {
      if (get().elevenVoice?.id === voice?.id) return;
      get().stopEleven();
      set({ elevenVoice: voice, elevenNotice: '' });
    },
    authorizeEleven(session) {
      set({ elevenAuthorization: session, elevenNotice: '' });
      get().setChatEngine('elevenlabs');
    },
    setChatEngine(engine) {
      const state = get();
      if (engine === 'elevenlabs' && (!state.elevenAuthorization?.active || !state.elevenVoice ||
          state.elevenVoice.id !== state.elevenAuthorization.voice)) {
        set({ elevenNotice: 'elevenlabs_live_consent' });
        return;
      }
      const queue = engine === 'elevenlabs'
        ? [...state.queue].sort((a, b) => (a.queuedAt ?? a.message.date) - (b.queuedAt ?? b.message.date)) : state.queue;
      set({ chatEngine: engine, queue, error: '', elevenNotice: '' });
      if (state.auto) next();
    },
    setElevenFallback: elevenFallback => set({ elevenFallback }),
    stopEleven() {
      const { elevenAuthorization, chatEngine, elevenFallback, track } = get();
      if (elevenAuthorization) void elevenLive.stop(elevenAuthorization.authorization).catch(() => undefined);
      if (track?.voice?.engine === 'elevenlabs' && !track.sample) stop();
      set({ elevenAuthorization: null, elevenNotice: '',
        ...(chatEngine === 'elevenlabs' ? { chatEngine: elevenFallback ? 'piper' : 'configured', auto: false } as const : {}) });
    },
    async refreshEleven(signal) {
      const session = get().elevenAuthorization;
      if (!session) return;
      const status = await elevenLive.status(signal);
      if (signal?.aborted || get().elevenAuthorization?.authorization !== session.authorization) return;
      set({ elevenAuthorization: { ...session, ...status, authorization: session.authorization },
        ...(status.reason ? { elevenNotice: status.reason } : {}) });
    },
    simulate(mode) {
      if (get().simulating) simulator.stop();
      else simulator.start(get().receive, mode);
      set(state => ({ simulating: !state.simulating }));
    },
    setMuted() {
      const muted = !get().muted;
      if (muted) stop();
      set({ muted, auto: false });
    },
    play() {
      const state = get().state;
      if (state === 'playing') { active?.playback?.pause(); active?.mirror?.pause(); set({ state: 'paused' }); }
      else if (state === 'paused') { active?.playback?.resume(); active?.mirror?.resume(); set({ state: 'playing' }); }
      else if (state === 'idle') next();
    },
    skip() { stop(); if (get().auto) next(); },
    repeat() {
      const track = get().track ?? get().previous;
      if (track && track.voice?.engine !== 'azure' && (track.voice?.engine !== 'elevenlabs' || track.sample)
          && get().state !== 'loading' && !get().muted) {
        discardPreparation();
        stop();
        void start(track);
      }
    },
    preview(track) {
      if (get().muted) { set({ error: 'muted' }); return; }
      if (active) { set({ error: 'player_busy' }); return; }
      unlockAudio();
      void start(track);
    },
    refreshBrowser: () => set({ browser: browserVoices() }),
    setModel: modelStatus => set(state => {
      if (JSON.stringify(state.modelStatus) === JSON.stringify(modelStatus)) return state;
      return { modelStatus };
    }),
    saveProfile(raw) {
      const name = raw.trim();
      if (!name) return;
      const { profiles, rules, voiceIds, routes, speed, volume, obsVolume, desktopMuted, obsMuted, voiceMode, readUserName } = get();
      set({ profiles: [...profiles.filter(profile => profile.name !== name), {
        name, rules, voiceIds, routes, speed, volume, obsVolume, desktopMuted, obsMuted, voiceMode, readUserName,
      }].slice(-12) });
    },
    loadProfile(name) {
      const profile = get().profiles.find(item => item.name === name);
      if (profile) {
        const { rules, voiceIds, routes, speed, volume, obsVolume, desktopMuted, obsMuted } = profile;
        const current = get();
        current.prefs({ rules, voiceIds, routes: routes ?? [], speed, volume, obsVolume: obsVolume ?? current.obsVolume,
          desktopMuted: desktopMuted ?? current.desktopMuted, obsMuted: obsMuted ?? current.obsMuted,
          voiceMode: profile.voiceMode === 'shuffle' ? 'shuffle' : 'fixed', readUserName: profile.readUserName === true });
      }
    },
    deleteProfile: name => set(({ profiles }) => ({ profiles: profiles.filter(profile => profile.name !== name) })),
  };
}, {
  name: 'streamvox-prefs-v1', version: 1,
  partialize: ({ language, rules, favorites, voiceIds, speed, volume, limit, expiry, priority, compact, profiles, sink, routes, output, obsVolume, desktopMuted, obsMuted, twitchClientId, twitchChannel, twitchLanguage, kickLanguage, voiceMode, tiktokLanguage, tiktokExperimental, readUserName }) => ({
    language, rules, favorites, voiceIds, speed, volume, limit, expiry, priority, compact, profiles, sink, routes, output, obsVolume, desktopMuted, obsMuted, twitchClientId, twitchChannel, twitchLanguage, kickLanguage, voiceMode, tiktokLanguage, tiktokExperimental, readUserName,
  }),
  merge: (saved, current) => {
    const data = saved as Partial<Preferences> | undefined;
    return { ...current, ...data, rules: { ...defaultRules, ...data?.rules }, voiceMode: data?.voiceMode === 'shuffle' ? 'shuffle' : 'fixed', readUserName: data?.readUserName === true };
  },
}));

export const keyFor = voiceKey;

export function currentVoices(state: Pick<Store, 'catalog' | 'browser' | 'modelStatus'>) {
  return [...(state.catalog ?? []), ...state.browser];
}

export function chatLanguages(state: Pick<Store, 'catalog' | 'browser' | 'modelStatus'>, selected: string) {
  return [...new Set(['es', 'en', selected, ...currentVoices(state)
    .filter(voice => voice.installed && canUseInChat(voice)).map(voice => voice.language)])];
}

export async function refreshVoiceCatalog() {
  const catalog = await voiceCatalog.list();
  useStudio.setState({ catalog });
}
