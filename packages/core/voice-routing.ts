import type { ChatMessage, Voice } from '../types';

export const routeScopes = ['user', 'event', 'role', 'platform'] as const;
export type VoiceScope = typeof routeScopes[number];
export type VoiceRoute = { scope: VoiceScope; match: string; language: string; voiceId: string };
export type VoiceMode = 'fixed' | 'shuffle';

export const voiceKey = (voice: Voice) => voice.engine + '/' + voice.id + (voice.speaker ? '#' + voice.speaker : '');

export function findVoice(voices: Voice[], key: string | undefined): Voice | undefined {
  if (!key) return;
  const exact = voices.find(voice => voiceKey(voice) === key);
  if (exact || !key.startsWith('piper/')) return exact;
  const [base, speakerText] = key.split('#');
  const voice = voices.find(item => voiceKey(item) === base);
  if (!voice || !speakerText) return;
  const speaker = Number(speakerText);
  if (voice.engine === 'piper' && Number.isInteger(speaker) && speaker >= 0 && speaker < (voice.speakerCount ?? 1)) {
    return { ...voice, speaker };
  }
}
export const normalizeMatch = (text: string) => text.normalize('NFKC').trim().toLowerCase();

export function selectVoice(message: ChatMessage, voices: Voice[], routes: VoiceRoute[], fallback: string | undefined,
  rotate?: (candidates: Voice[]) => Voice | undefined) {
  const candidates = voices.filter(voice => voice.installed && voice.language === message.language);
  const values: Record<VoiceScope, string[]> = {
    user: [normalizeMatch(message.user), normalizeMatch(message.login ?? message.user)], event: [message.metadata.event], role: message.roles, platform: [message.platform],
  };
  for (const scope of routeScopes) {
    for (const route of routes) {
      if (route.scope !== scope || route.language !== message.language || !values[scope].includes(route.match)) continue;
      const voice = findVoice(candidates, route.voiceId);
      if (voice) return voice;
    }
  }
  return rotate?.(candidates) ?? findVoice(candidates, fallback) ?? candidates[0];
}

export class VoiceRotation {
  private cycles = new Map<string, { used: Set<string>; last?: string }>();

  pick(language: string, voices: Voice[]): Voice | undefined {
    const selection = this.reserve(language, voices);
    selection?.commit();
    return selection?.voice;
  }

  reserve(language: string, voices: Voice[]) {
    const available = new Map<string, Voice>();
    for (const voice of voices) {
      available.set(voiceKey(voice), voice);
      if (voice.engine === 'piper') {
        for (let speaker = 1; speaker < (voice.speakerCount ?? 1); speaker++) {
          const variant = { ...voice, speaker };
          available.set(voiceKey(variant), variant);
        }
      }
    }
    if (!available.size) return;

    const previous = this.cycles.get(language);
    const used = new Set(previous ? [...previous.used].filter(key => available.has(key)) : []);
    let remaining = [...available.keys()].filter(key => !used.has(key));
    if (!remaining.length) {
      used.clear();
      remaining = [...available.keys()];
    }
    if (remaining.length > 1) remaining = remaining.filter(key => key !== previous?.last);

    const chosen = remaining[Math.floor(Math.random() * remaining.length)];
    return {
      voice: available.get(chosen)!,
      commit: () => { used.add(chosen); this.cycles.set(language, { used, last: chosen }); },
    };
  }
}
