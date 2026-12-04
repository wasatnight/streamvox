import { expect, it } from 'vitest';
import { simulate } from '../packages/connectors';
import { kokoroVoices } from '../packages/core/engines';
import { selectVoice, voiceKey } from '../packages/core/voice-routing';
import type { VoiceRoute } from '../packages/core/voice-routing';

it('applies user rules ahead of platform rules and preserves the language boundary', () => {
  const voices = kokoroVoices(true);
  const dora = voices.find(voice => voice.id === 'ef_dora')!;
  const alex = voices.find(voice => voice.id === 'em_alex')!;
  const bella = voices.find(voice => voice.id === 'af_bella')!;
  const routes: VoiceRoute[] = [
    { scope: 'platform', match: 'twitch', language: 'es', voiceId: voiceKey(dora) },
    { scope: 'user', match: 'luna', language: 'es', voiceId: voiceKey(alex) },
    { scope: 'user', match: 'luna', language: 'en', voiceId: voiceKey(bella) },
  ];
  expect(selectVoice(simulate('Hola', 'Ｌｕｎａ', 'twitch', 'es'), voices, routes, '')).toBe(alex);
  expect(selectVoice(simulate('Hello', 'Luna', 'twitch', 'en'), voices, routes, '')).toBe(bella);
  expect(selectVoice(simulate('Hola', 'Otro', 'twitch', 'es'), voices, routes, '')).toBe(dora);
  expect(selectVoice(simulate('Hola', 'Luna', 'twitch', 'es'), [dora], routes, '')).toBe(dora);
});
