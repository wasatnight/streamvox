import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { Simulator } from '../../../packages/connectors';
import type { SimulatorMode } from '../../../packages/connectors';
import { announceAuthor, defaultRules, enqueue, fresh, Moderator } from '../../../packages/core/moderation';
import type { QueueItem, Reason, Rules } from '../../../packages/core/moderation';
import { browserVoices, engines, kokoroVoices, unlockAudio } from '../../../packages/core/engines';
import type { ModelStatus } from '../../../packages/core/engines';
import { findVoice, selectVoice, VoiceRotation, voiceKey } from '../../../packages/core/voice-routing';
import type { VoiceMode, VoiceRoute } from '../../../packages/core/voice-routing';
import { ChatAuthorColors, chatAuthorColor } from '../../../packages/core/chat-author';
import { overlayPlayback } from '../../../packages/core/obs';
import { canUseInChat, supportsObs, voiceCatalog } from '../../../packages/core/voice-catalog';
import type { ObsStatus } from '../../../packages/core/obs';
import type { TwitchConnection } from '../../../packages/connectors/twitch';
import type { KickConnection } from '../../../packages/connectors/kick';
import type { TikTokConnection } from '../../../packages/connectors/tiktok';
import { audioMeter } from '../../../packages/core/engines';
import type { ChatMessage, EngineId, Language, OutputRoute, Platform, Playback, Voice } from '../../../packages/types';

type HistoryItem = { message: ChatMessage; authorColor: string; reason?: Reason; speech?: string };
type Profile = { name: string; rules: Rules; voiceIds: Record<string, string>; routes: VoiceRoute[]; speed: number; volume: number; voiceMode?: VoiceMode; readUserName?: boolean };
type Preferences = {
  language: Language; rules: Rules; favorites: string[]; voiceIds: Record<string, string>;
  speed: number; volume: number; limit: number; expiry: number; priority: boolean; compact: boolean; voiceMode: VoiceMode; readUserName: boolean;
  profiles: Profile[]; sink: string; routes: VoiceRoute[]; output: OutputRoute; obsVolume: number;
  twitchClientId: string; twitchChannel: string; twitchLanguage: string;
  kickLanguage: string;
  tiktokLanguage: string; tiktokExperimental: boolean;
};
type Track = { text: string; title: string; language: string; voice?: Voice; source?: string; sample?: boolean; platform?: Platform; authorColor?: string };
type Status = 'idle' | 'loading' | 'playing' | 'paused';
type Store = Preferences & {
  chat: HistoryItem[]; queue: QueueItem[]; auto: boolean; simulating: boolean; muted: boolean;
  state: Status; track: Track | null; previous: Track | null; engineId: EngineId | null;
  browser: Voice[]; catalog: Voice[] | null; modelStatus: ModelStatus | null; error: string; latency: number | null;
  latencyDetail: (NonNullable<Playback['timing']> & { queue?: number; moderation?: number; obsStart?: number }) | null;
  twitch: Omit<TwitchConnection, 'events' | 'epoch' | 'cursor'> | null;
  kick: Omit<KickConnection, 'events' | 'epoch' | 'cursor'> | null;
  tiktok: Omit<TikTokConnection, 'events' | 'epoch' | 'cursor'> | null;
  obs: Pick<ObsStatus, 'enabled' | 'attached'> | null;
  prefs: (partial: Partial<Preferences>) => void; receive: (message: ChatMessage) => void;
  remove: (id: string) => void; clear: () => void; expire: () => void; setAuto: (active: boolean) => void;
  simulate: (mode?: SimulatorMode) => void; setMuted: () => void; play: () => void; skip: () => void; repeat: () => void;
  preview: (track: Track) => void; refreshBrowser: () => void; setModel: (status: ModelStatus | null) => void;
  saveProfile: (name: string) => void; loadProfile: (name: string) => void; deleteProfile: (name: string) => void;
};
const moderator = new Moderator();
const simulator = new Simulator();
const rotation = new VoiceRotation();
const authorColors = new ChatAuthorColors();
type Session = { abort: AbortController; output: OutputRoute; playback?: Playback; mirror?: Playback };
let active: Session | undefined;

export const useStudio = create<Store>()(persist((set, get) => {
  function stop() {
    const session = active;
    active = undefined;
    session?.abort.abort();
    session?.playback?.stop();
    set({ state: 'idle', track: null, engineId: null });
  }

  async function start(track: Track, queuedItem?: QueueItem) {
    const state = get();
    if (state.muted || active) return;
    const available = currentVoices(state).filter(voice => voice.installed && canUseInChat(voice) &&
      voice.language === track.language && (state.output === 'desktop' || supportsObs(voice)));
    const voice = track.voice ?? findVoice(available, state.voiceIds[track.language]) ?? available[0];
    if (voice?.engine === 'azure' && (!track.sample || state.output !== 'desktop')) {
      set({ error: 'azure_samples_only' }); return;
    }
    if (!voice?.installed || (state.output === 'obs' && !supportsObs(voice))) {
      set({ error: state.output === 'obs' ? 'obs_kokoro' : 'no_voice', auto: false }); return;
    }
    const session: Session = { abort: new AbortController(), output: state.output };
    active = session;
    set({ state: 'loading', track: { ...track, voice }, error: '', engineId: voice.engine });
    const started = performance.now();
    try {
      const synthesisText = track.platform && state.readUserName ? announceAuthor(track.title, track.text, state.rules.words) : undefined;
      session.playback = await engines[voice.engine].start({
        text: track.text, voice, speed: state.speed, volume: state.output === 'obs' ? state.obsVolume : state.volume,
        synthesisText,
        sink: state.sink, output: state.output, title: track.title, source: track.source ?? '', sample: track.sample,
        platform: track.platform, authorColor: track.authorColor,
      }, session.abort.signal);
      if (active !== session) { session.playback.stop(); return; }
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
      set({
        state: 'playing', latency: voice.engine !== 'browser' ? Math.round(performance.now() - started) : null,
        latencyDetail: timing ? {
          ...timing, queue: queuedItem?.queuedAt === undefined ? undefined : started - queuedItem.queuedAt,
          moderation: queuedItem?.moderationMs,
        } : null,
      });
      void session.playback.startedAt?.then(at => {
        if (at === null || active !== session) return;
        const detail = get().latencyDetail;
        if (detail) set({ latencyDetail: { ...detail, obsStart: at - started } });
      });
      await session.playback.done;
      if (active !== session) return;
      set({ previous: track });
      stop();
      if (get().auto) next();
    } catch (error) {
      if (active !== session) return;
      stop();
      set(current => ({
        error: error instanceof Error ? error.message : 'speech_failed', auto: false,
        queue: queuedItem && current.queue.length < current.limit
          ? fresh([queuedItem, ...current.queue], current.expiry)
          : current.queue,
      }));
    }
  }

  function next() {
    if (active || get().muted) return;
    get().expire();
    const [item, ...queue] = get().queue;
    if (!item) return;
    const state = get();
    const { routes, voiceIds, output, voiceMode } = state;
    const voices = currentVoices(state).filter(voice => canUseInChat(voice) && (output === 'desktop' || supportsObs(voice)));
    const { language, platform, user } = item.message;
    const rotate = voiceMode === 'shuffle' ? (candidates: Voice[]) => rotation.pick(language, candidates) : undefined;
    const voice = selectVoice(item.message, voices, routes, voiceIds[language], rotate);
    if (!voice) {
      set({ error: output === 'obs' ? 'obs_kokoro' : 'no_voice', auto: false });
      return;
    }
    set({ queue });
    const source = { twitch: 'Twitch', kick: 'Kick', tiktok: 'TikTok LIVE', simulator: state.language === 'es' ? 'Simulador' : 'Simulator' };
    void start({ text: item.text, title: user, language, voice, source: source[item.message.source],
      platform, authorColor: item.authorColor ?? chatAuthorColor(item.message) }, item);
  }

  return {
    language: 'es', rules: defaultRules, favorites: [], voiceIds: { es: '', en: '' }, voiceMode: 'fixed', readUserName: false,
    speed: 1, volume: 0.85, limit: 20, expiry: 45, priority: true, compact: false, profiles: [], sink: '', routes: [], output: 'desktop', obsVolume: 0.85,
    twitchClientId: '', twitchChannel: '', twitchLanguage: 'es', twitch: null, obs: null,
    kickLanguage: 'es', kick: null,
    tiktokLanguage: 'es', tiktokExperimental: false, tiktok: null,
    chat: [], queue: [], auto: false, simulating: false, muted: false,
    state: 'idle', track: null, previous: null, engineId: null, browser: [], catalog: null, modelStatus: null, error: '', latency: null, latencyDetail: null,
    prefs(partial) {
      set(partial);
      if (active?.output === 'desktop' && partial.volume !== undefined) active.playback?.setVolume(partial.volume);
      if (active?.output === 'obs' && partial.obsVolume !== undefined) active.playback?.setVolume(partial.obsVolume);
    },
    receive(message) {
      const state = get();
      const authorColor = authorColors.assign(message);
      const received = performance.now();
      const decision = moderator.apply(message, state.rules);
      const queuedAt = performance.now();
      const clean = fresh(state.queue, state.expiry);
      const queue = decision.ok ? enqueue(clean, {
        message, text: decision.text, authorColor, queuedAt, moderationMs: queuedAt - received,
      }, state.limit, state.priority) : clean;
      const reason = !decision.ok ? decision.reason : queue ? undefined : 'queueFull';
      set({ queue: queue ?? clean, chat: [...state.chat, { message, authorColor, reason, speech: decision.ok ? decision.text : undefined }].slice(-100) });
      if (state.auto) next();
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
      if (track && track.voice?.engine !== 'azure' && get().state !== 'loading' && !get().muted) { stop(); void start(track); }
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
      const { profiles, rules, voiceIds, routes, speed, volume, voiceMode, readUserName } = get();
      set({ profiles: [...profiles.filter(profile => profile.name !== name), { name, rules, voiceIds, routes, speed, volume, voiceMode, readUserName }].slice(-12) });
    },
    loadProfile(name) {
      const profile = get().profiles.find(item => item.name === name);
      if (profile) {
        const { rules, voiceIds, routes, speed, volume } = profile;
        get().prefs({ rules, voiceIds, routes: routes ?? [], speed, volume, voiceMode: profile.voiceMode === 'shuffle' ? 'shuffle' : 'fixed', readUserName: profile.readUserName === true });
      }
    },
    deleteProfile: name => set(({ profiles }) => ({ profiles: profiles.filter(profile => profile.name !== name) })),
  };
}, {
  name: 'streamvox-prefs-v1', version: 1,
  partialize: ({ language, rules, favorites, voiceIds, speed, volume, limit, expiry, priority, compact, profiles, sink, routes, output, obsVolume, twitchClientId, twitchChannel, twitchLanguage, kickLanguage, voiceMode, tiktokLanguage, tiktokExperimental, readUserName }) => ({
    language, rules, favorites, voiceIds, speed, volume, limit, expiry, priority, compact, profiles, sink, routes, output, obsVolume, twitchClientId, twitchChannel, twitchLanguage, kickLanguage, voiceMode, tiktokLanguage, tiktokExperimental, readUserName,
  }),
  merge: (saved, current) => {
    const data = saved as Partial<Preferences> | undefined;
    return { ...current, ...data, rules: { ...defaultRules, ...data?.rules }, voiceMode: data?.voiceMode === 'shuffle' ? 'shuffle' : 'fixed', readUserName: data?.readUserName === true };
  },
}));

export const keyFor = voiceKey;

export function currentVoices(state: Pick<Store, 'catalog' | 'browser' | 'modelStatus'>) {
  return [...(state.catalog ?? kokoroVoices(Boolean(state.modelStatus?.installed))), ...state.browser];
}

export function chatLanguages(state: Pick<Store, 'catalog' | 'browser' | 'modelStatus'>, selected: string) {
  return [...new Set(['es', 'en', selected, ...currentVoices(state)
    .filter(voice => voice.installed && canUseInChat(voice)).map(voice => voice.language)])];
}

export async function refreshVoiceCatalog() {
  const catalog = await voiceCatalog.list();
  useStudio.setState({ catalog });
}
