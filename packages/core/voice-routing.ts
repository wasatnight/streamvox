import type { ChatMessage, Language, Voice } from '../types';

export const routeScopes = ['user', 'event', 'role', 'platform'] as const;
export type VoiceScope = typeof routeScopes[number];
export type VoiceRoute = { scope: VoiceScope; match: string; language: Language; voiceId: string };

export const voiceKey = (voice: Voice) => voice.engine + '/' + voice.id;
export const normalizeMatch = (text: string) => text.normalize('NFKC').trim().toLowerCase();

export function selectVoice(message: ChatMessage, voices: Voice[], routes: VoiceRoute[], fallback: string) {
  const candidates = voices.filter(voice => voice.installed && voice.language === message.language);
  const values: Record<VoiceScope, string[]> = {
    user: [normalizeMatch(message.user), normalizeMatch(message.login ?? message.user)], event: [message.metadata.event], role: message.roles, platform: [message.platform],
  };
  for (const scope of routeScopes) {
    for (const route of routes) {
      if (route.scope !== scope || route.language !== message.language || !values[scope].includes(route.match)) continue;
      const voice = candidates.find(candidate => voiceKey(candidate) === route.voiceId);
      if (voice) return voice;
    }
  }
  return candidates.find(voice => voiceKey(voice) === fallback) ?? candidates[0];
}
