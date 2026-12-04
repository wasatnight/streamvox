export type Language = 'es' | 'en';
export type Platform = 'twitch' | 'kick' | 'tiktok';
export type Role = 'viewer' | 'subscriber' | 'mod';
export type ChatMessage = {
  id: string;
  source: 'simulator';
  platform: Platform;
  channel: string;
  user: string;
  roles: Role[];
  text: string;
  date: number;
  language: Language;
  metadata: { event: 'chat' | 'highlight' };
};
export interface ChatConnector {
  start(onMessage: (message: ChatMessage) => void): void;
  stop(): void;
}
export type EngineId = 'kokoro' | 'browser';
export type Voice = {
  id: string; name: string; engine: EngineId; language: Language; locale: string;
  license: string | null; origin: string; installed: boolean; commercial: 'per-license' | 'unknown';
};
export type Playback = {
  pause(): void; resume(): void; stop(): void; setVolume(value: number): void; done: Promise<void>;
};
export interface TTSEngine {
  start(request: { text: string; voice: Voice; speed: number; volume: number; sink: string }, signal: AbortSignal): Promise<Playback>;
}
