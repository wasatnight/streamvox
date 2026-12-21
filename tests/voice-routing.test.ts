import { expect, it, vi } from 'vitest';
import { simulate, Simulator } from '../packages/connectors';
import { ChatAuthorColors } from '../packages/core/chat-author';
import type { Voice } from '../packages/types';

const fixture = (id: string, language: string): Voice => ({
  id, name: id, engine: 'piper', language, locale: language, installed: true,
  license: null, commercial: 'unknown', origin: '',
});

const piperVoices = () => [fixture('ef_dora', 'es'), fixture('em_alex', 'es'),
  fixture('em_santa', 'es'), fixture('af_bella', 'en')];
import { selectVoice, VoiceRotation, voiceKey } from '../packages/core/voice-routing';
import type { VoiceRoute } from '../packages/core/voice-routing';

it('applies user rules ahead of platform rules and preserves the language boundary', () => {
  const voices = piperVoices();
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

it('rotates through compatible voices before repeating and honors explicit assignments', () => {
  const rotation = new VoiceRotation();
  const voices = piperVoices();
  const message = simulate('Hola', 'Luna', 'kick', 'es');
  const select = (routes: VoiceRoute[] = []) =>
    selectVoice(message, voices, routes, '', choices => rotation.pick(message.language, choices))!;
  const firstCycle = [select(), select(), select()];
  expect(new Set(firstCycle.map(voiceKey)).size).toBe(3);
  expect(firstCycle.every(voice => voice.language === 'es')).toBe(true);
  expect(voiceKey(select())).not.toBe(voiceKey(firstCycle[2]));
  expect(select([{ scope: 'platform', match: 'kick', language: 'es', voiceId: 'piper/ef_dora' }]).id).toBe('ef_dora');
  expect(selectVoice(message, voices, [], 'piper/em_alex')?.id).toBe('em_alex');
});

it('rotates through individual Piper speakers and checks which packages remain available', () => {
  const rotation = new VoiceRotation();
  const [dora] = piperVoices();
  const piper = { ...dora, engine: 'piper' as const, id: 'bank', speakerCount: 3 };
  const firstCycle = Array.from({ length: 3 }, () => rotation.pick('es', [piper])!);
  expect(new Set(firstCycle.map(voiceKey))).toEqual(new Set(['piper/bank', 'piper/bank#1', 'piper/bank#2']));
  expect(rotation.pick('es', [dora])).toBe(dora);
  expect(rotation.pick('es', [])).toBeUndefined();
});

it('keeps a chat color for the same account across messages and normalizes display variations', () => {
  const colors = new ChatAuthorColors();
  const luna = colors.assign({ user: 'Luna', login: 'luna', platform: 'twitch' });
  expect(colors.assign({ user: 'LUNA', login: 'Ｌｕｎａ', platform: 'twitch' })).toBe(luna);
  const channels = ['Mar', 'Eva', 'Paz', 'Ana'].map(user => colors.assign({ user, platform: 'kick' }));
  expect(new Set([luna, ...channels]).size).toBe(5);
});

it('keeps separate colors across a busy stream and remembers early authors', () => {
  const colors = new ChatAuthorColors();
  const first = colors.assign({ platform: 'twitch', user: 'Luna' });
  const crowd = Array.from({ length: 4000 }, (_, index) =>
    colors.assign({ platform: 'kick', user: 'viewer' + index }));
  expect(new Set([first, ...crowd]).size).toBe(4001);
  expect(colors.assign({ platform: 'twitch', user: 'LUNA' })).toBe(first);
  expect(colors.assign({ platform: 'kick', user: 'Luna' })).not.toBe(first);
});

it('generates a crowd of 64 viewers with returning authors', () => {
  vi.useFakeTimers();
  const simulator = new Simulator();
  try {
    const authors: string[] = [];
    simulator.start(event => authors.push(event.platform + '/' + event.user), 'crowd');
    vi.advanceTimersByTime(79 * 360);
    expect(authors).toHaveLength(80);
    expect(new Set(authors).size).toBe(64);
    expect(authors[0]).toBe(authors[4]);
    simulator.stop();
    vi.advanceTimersByTime(360);
    expect(authors).toHaveLength(80);
  } finally {
    simulator.stop();
    vi.useRealTimers();
  }
});
