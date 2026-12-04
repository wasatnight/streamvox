import type { ChatMessage } from '../types';
import { normalizeMatch } from './voice-routing';

type Author = Pick<ChatMessage, 'user' | 'login' | 'platform'>;
const palette = [
  'hsl(275 76% 79%)', 'hsl(38 80% 76%)', 'hsl(192 68% 75%)', 'hsl(340 81% 78%)',
  'hsl(144 63% 77%)', 'hsl(225 82% 80%)', 'hsl(13 78% 76%)', 'hsl(93 66% 77%)',
];

function authorIdentity({ user, login, platform }: Author) {
  return platform + '/' + normalizeMatch(login || user);
}

export function chatAuthorColor(author: Author) {
  let hash = 2166136261;
  for (const character of authorIdentity(author)) {
    hash = Math.imul(hash ^ character.codePointAt(0)!, 16777619);
  }
  const color = hash >>> 0;
  return `hsl(${color % 360} ${62 + ((color >>> 9) % 14)}% ${74 + ((color >>> 17) % 8)}%)`;
}

export class ChatAuthorColors {
  private assigned = new Map<string, string>();

  assign(author: Author) {
    const identity = authorIdentity(author);
    const existing = this.assigned.get(identity);
    if (existing) return existing;
    const color = palette[this.assigned.size] ?? chatAuthorColor(author);
    if (this.assigned.size < 256) this.assigned.set(identity, color);
    return color;
  }
}
