import type { ChatMessage, Platform, Role } from '../types';

export const platforms: Platform[] = ['twitch', 'kick', 'tiktok'];
export const roles: Role[] = ['viewer', 'subscriber', 'mod'];
export type Rules = {
  bots: string; muted: string; allowedUsers: string; deniedUsers: string; words: string;
  platforms: Platform[]; roles: Role[]; commands: boolean; duplicates: boolean; repeat: boolean;
  emoji: boolean; mentions: boolean; url: 'omit' | 'replace' | 'keep'; dictionary: string;
  maxLength: number; globalSeconds: number; userSeconds: number;
};
export const defaultRules: Rules = {
  bots: 'Nightbot, StreamElements, Moobot', muted: '', allowedUsers: '', deniedUsers: '', words: '',
  platforms, roles, commands: true, duplicates: true, repeat: true, emoji: true, mentions: false,
  url: 'omit', dictionary: '', maxLength: 240, globalSeconds: 0, userSeconds: 0,
};
export type Reason = 'bot' | 'muted' | 'deny' | 'allow' | 'platform' | 'role' | 'command' | 'words' |
  'long' | 'repeated' | 'duplicate' | 'cooldown' | 'userCooldown' | 'empty' | 'queueFull';
export type Decision = { ok: true; text: string } | { ok: false; reason: Reason };
const normalize = (text: string) => text.normalize('NFKC').replace(/[\p{Cc}\p{Cf}\uFE0F]/gu, '').trim();
const fold = (text: string) => normalize(text).toLowerCase();
const entries = (text: string) => text.split(/[,\n]/).map(fold).filter(Boolean);
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function announceAuthor(user: string, text: string, blockedWords: string) {
  const raw = normalize(user);
  const name = Array.from(raw.replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()).slice(0, 60).join('').trim();
  const disallowed = entries(blockedWords).some(word => fold(raw).includes(word) || fold(name).includes(word));
  if (!/[\p{L}\p{N}]/u.test(name) || /(?:https?:\/\/|www\.)/iu.test(raw) || disallowed) return text;
  return name + '. ' + text;
}

export class Moderator {
  private seen: { text: string; user: string; date: number; platform: Platform }[] = [];

  apply(message: ChatMessage, rules: Rules, now = Date.now()): Decision {
    const raw = normalize(message.text);
    const user = fold(message.login ?? message.user);
    const matchingUser = (list: string[]) => list.includes(user) || list.includes(fold(message.user));
    const allowed = entries(rules.allowedUsers);
    if (!raw) return { ok: false, reason: 'empty' };
    if (matchingUser(entries(rules.bots))) return { ok: false, reason: 'bot' };
    if (matchingUser(entries(rules.muted))) return { ok: false, reason: 'muted' };
    if (matchingUser(entries(rules.deniedUsers))) return { ok: false, reason: 'deny' };
    if (allowed.length && !matchingUser(allowed)) return { ok: false, reason: 'allow' };
    if (!rules.platforms.includes(message.platform)) return { ok: false, reason: 'platform' };
    if (!message.roles.some(role => rules.roles.includes(role))) return { ok: false, reason: 'role' };
    if (rules.commands && /^[!/]/u.test(raw)) return { ok: false, reason: 'command' };
    if (Array.from(raw).length > rules.maxLength) return { ok: false, reason: 'long' };
    if (rules.repeat && /(\S)\1{7}/iu.test(raw)) return { ok: false, reason: 'repeated' };
    if (entries(rules.words).some(word => fold(raw).includes(word))) return { ok: false, reason: 'words' };
    let spoken = rules.emoji && message.metadata.textWithoutEmotes !== undefined ? normalize(message.metadata.textWithoutEmotes) : raw;
    if (rules.url !== 'keep') {
      const replacement = rules.url === 'replace' ? (message.language === 'es' ? ' enlace ' : ' link ') : ' ';
      spoken = spoken.replace(/(?:https?:\/\/|www\.)[^\s<]+/giu, replacement);
    }
    if (rules.mentions) spoken = spoken.replace(/@[\p{L}\p{N}_]+/gu, ' ');
    if (rules.emoji) spoken = spoken.replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\u20E3]/gu, '');
    for (const line of rules.dictionary.split('\n').slice(0, 50)) {
      const separator = line.indexOf('=');
      if (separator < 1) continue;
      const word = normalize(line.slice(0, separator));
      const pronunciation = normalize(line.slice(separator + 1));
      if (word && pronunciation) {
        spoken = spoken.replace(new RegExp('(?<![\\p{L}\\p{N}])' + escape(word) + '(?![\\p{L}\\p{N}])', 'giu'), () => pronunciation);
      }
    }
    spoken = Array.from(spoken.replace(/\s+/gu, ' ').trim()).slice(0, 500).join('');
    if (!spoken) return { ok: false, reason: 'empty' };
    const fingerprint = fold(spoken);
    this.seen = this.seen.filter(entry => now - entry.date <= 120_000);
    if (rules.duplicates && this.seen.some(entry => entry.text === fingerprint && now - entry.date < 30_000)) return { ok: false, reason: 'duplicate' };
    if (this.seen.some(entry => now - entry.date < rules.globalSeconds * 1000)) return { ok: false, reason: 'cooldown' };
    if (this.seen.some(entry => entry.user === user && entry.platform === message.platform && now - entry.date < rules.userSeconds * 1000)) return { ok: false, reason: 'userCooldown' };
    this.seen.push({ text: fingerprint, user, date: now, platform: message.platform });
    return { ok: true, text: spoken };
  }
}

export type QueueItem = { message: ChatMessage; text: string; authorColor?: string; queuedAt?: number; moderationMs?: number };
export function fresh(items: QueueItem[], expirySeconds: number, now = Date.now()) {
  return items.filter(item => now - item.message.date < expirySeconds * 1000);
}

export function enqueue(items: QueueItem[], item: QueueItem, limit: number, priority: boolean) {
  if (items.length >= limit) return null;
  if (!priority || item.message.metadata.event !== 'highlight') return [...items, item];
  const regular = items.findIndex(entry => entry.message.metadata.event === 'chat');
  return regular < 0 ? [...items, item] : [...items.slice(0, regular), item, ...items.slice(regular)];
}
