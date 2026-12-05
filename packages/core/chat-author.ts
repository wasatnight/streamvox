import type { ChatMessage } from '../types';
import { normalizeMatch } from './voice-routing';

type Author = Pick<ChatMessage, 'user' | 'login' | 'platform'>;
const hueCount = 360;
const toneSteps = 18;
const variations = toneSteps ** 2;
const paletteSize = hueCount * variations;

function paletteColor(index: number) {
  const position = index % hueCount;
  // A coprime step gives consecutive authors visibly separated hues.
  const hue = (275 + position * 137) % hueCount;
  const variation = (position * 29 + Math.floor(index / hueCount)) % variations;
  const saturation = 58 + variation % toneSteps;
  const lightness = 71 + Math.floor(variation / toneSteps);
  return `hsl(${hue} ${saturation}% ${lightness}%)`;
}

function authorIdentity({ user, login, platform }: Author) {
  return platform + '/' + normalizeMatch(login || user);
}

export function chatAuthorColor(author: Author) {
  let hash = 2166136261;
  for (const character of authorIdentity(author)) {
    hash = Math.imul(hash ^ character.codePointAt(0)!, 16777619);
  }
  return paletteColor((hash >>> 0) % paletteSize);
}

export class ChatAuthorColors {
  private assigned = new Map<string, string>();

  assign(author: Author) {
    const identity = authorIdentity(author);
    const existing = this.assigned.get(identity);
    if (existing) return existing;
    if (this.assigned.size >= paletteSize) return chatAuthorColor(author);
    const color = paletteColor(this.assigned.size);
    this.assigned.set(identity, color);
    return color;
  }
}
