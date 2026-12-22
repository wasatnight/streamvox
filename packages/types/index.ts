export type Language = 'es' | 'en';
export type Platform = 'twitch' | 'kick' | 'tiktok';
export type Role = 'viewer' | 'subscriber' | 'mod';
export type ChatMessage = {
  id: string;
  source: 'simulator' | 'twitch' | 'kick' | 'tiktok';
  platform: Platform;
  channel: string;
  user: string;
  login?: string;
  roles: Role[];
  text: string;
  date: number;
  language: string;
  metadata: { event: 'chat' | 'highlight'; textWithoutEmotes?: string };
};
export interface ChatConnector {
  start(onMessage: (message: ChatMessage) => void): void;
  stop(): void;
}
export type OutputRoute = 'desktop' | 'obs';
export type EngineId = 'browser' | 'piper' | 'api-local' | 'azure' | 'elevenlabs' | 'personal' | 'character';
export type Voice = {
  id: string; name: string; engine: EngineId; language: string; locale: string;
  license: string | null; origin: string; installed: boolean; commercial: 'per-license' | 'unknown';
  provider?: string; character?: boolean; previewOnly?: boolean;
  quality?: string; bytes?: number; speaker?: number; speakerCount?: number; speakers?: Record<number, string>;
};
export type Playback = {
  pause(): void; resume(): void; stop(): void; setVolume(value: number): void; done: Promise<void>;
  setMuted?(muted: boolean): void;
  timing?: { request: number; decode?: number; engine?: number; startup?: number; load?: number; prompt?: number; generate?: number; cached: boolean; prepared?: boolean };
  startedAt?: Promise<number | null>;
};
export type SpeechRequest = {
  text: string; synthesisText?: string; voice: Voice; speed: number; volume: number; muted?: boolean;
  sink: string; output: OutputRoute; title: string; source: string; sample?: boolean; platform?: Platform; authorColor?: string;
  elevenLive?: { authorization: string; messageId: string };
};
export type PreparedSpeech = {
  audio: ArrayBuffer | AudioBuffer;
  timing: NonNullable<Playback['timing']>;
};
export interface TTSEngine {
  start(request: SpeechRequest, signal: AbortSignal, prepared?: PreparedSpeech): Promise<Playback>;
}
