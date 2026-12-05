import { describe, expect, it } from 'vitest';
import { simulate } from '../packages/connectors';
import { announceAuthor, defaultRules, enqueue, fresh, Moderator } from '../packages/core/moderation';

describe('moderation', () => {
  const send = (text: string, user = 'Tester') => simulate(text, user, 'twitch', 'es');
  it('normalizes bot names, blocks commands and reports the reason', () => {
    const filter = new Moderator();
    expect(filter.apply(send('Hola', 'Ｎｉｇｈｔｂｏｔ'), defaultRules)).toEqual({ ok: false, reason: 'bot' });
    expect(filter.apply(send('！discord'), defaultRules)).toEqual({ ok: false, reason: 'command' });
    expect(filter.apply(send('oooooooo'), defaultRules)).toEqual({ ok: false, reason: 'repeated' });
  });
  it('uses final speech for duplicate matching', () => {
    const filter = new Moderator();
    const rules = { ...defaultRules, mentions: true, dictionary: 'OBS=O Be Ese' };
    expect(filter.apply(send('OBS @canal 😀 https://example.test'), rules, 2000)).toEqual({ ok: true, text: 'O Be Ese' });
    expect(filter.apply(send('O Be Ese'), rules, 2001)).toEqual({ ok: false, reason: 'duplicate' });
  });
  it('respects role, source, name and cooldown rules', () => {
    const filter = new Moderator();
    const rules = { ...defaultRules, allowedUsers: 'Tester', userSeconds: 3, roles: ['viewer'] as RulesRoles };
    expect(filter.apply(send('Hola', 'Otro'), rules, 1)).toEqual({ ok: false, reason: 'allow' });
    expect(filter.apply(simulate('Hola', 'Tester', 'twitch', 'es', 'mod'), rules, 1)).toEqual({ ok: false, reason: 'role' });
    expect(filter.apply(send('Hola'), rules, 1).ok).toBe(true);
    expect(filter.apply(send('Listo'), rules, 2999)).toEqual({ ok: false, reason: 'userCooldown' });
  });
});
type RulesRoles = typeof defaultRules.roles;

it('announces a readable name and preserves the complete message', () => {
  expect(announceAuthor('🌙Luna_Pixel', 'Hola.', '')).toBe('Luna Pixel. Hola.');
  expect(announceAuthor('禁止 33', 'Hola.', 'prohibida')).toBe('禁止 33. Hola.');
  expect(announceAuthor('Prohibida', 'Hola.', 'prohibida')).toBe('Hola.');
  expect(announceAuthor('https://example.org', 'Hola.', '')).toBe('Hola.');
  expect(announceAuthor('⚡', 'Hola.', '')).toBe('Hola.');
  const body = 'Hola '.repeat(100);
  expect(announceAuthor('A'.repeat(75), body, '')).toBe('A'.repeat(60) + '. ' + body);
});

describe('queue', () => {
  it('preserves FIFO among priorities, enforces its limit and drops stale work', () => {
    const regular = { message: simulate('Normal', 'A', 'kick', 'es'), text: 'Normal' };
    const priority = { message: simulate('Prioridad', 'B', 'twitch', 'es', 'viewer', true), text: 'Prioridad' };
    const queue = enqueue([regular], priority, 2, true)!;
    expect(queue).toEqual([priority, regular]);
    expect(enqueue(queue, priority, 2, true)).toBeNull();
    expect(fresh(queue, 15, Date.now() + 16_000)).toEqual([]);
  });
});
