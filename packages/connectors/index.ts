import type { ChatConnector, ChatMessage, Language, Platform, Role } from '../types';
const examples = [
  { text: '¡Qué gusto verles en el directo!', user: 'LunaPixel', platform: 'twitch', language: 'es' },
  { text: 'The stream sounds great tonight.', user: 'PixelHarbor', platform: 'kick', language: 'en' },
  { text: '!discord', user: 'Nightbot', platform: 'twitch', language: 'es' },
  { text: 'Saludos a toda la comunidad.', user: 'NebulaMX', platform: 'tiktok', language: 'es' },
  { text: 'Welcome in, everyone!', user: 'EchoLane', platform: 'twitch', language: 'en' },
] as const;

export function simulate(text: string, user: string, platform: Platform, language: Language, role: Role = 'viewer', priority = false): ChatMessage {
  return {
    id: crypto.randomUUID(), source: 'simulator', text, user: user.trim() || 'Invitado',
    platform, language, roles: [role], channel: 'streamvox-demo', date: Date.now(),
    metadata: { event: priority ? 'highlight' : 'chat' },
  };
}

export class Simulator implements ChatConnector {
  private timer?: ReturnType<typeof setInterval>;
  private index = 0;

  start(onMessage: (message: ChatMessage) => void) {
    this.stop();
    const send = () => {
      const item = examples[this.index++ % examples.length];
      onMessage(simulate(item.text, item.user, item.platform, item.language));
    };
    send();
    this.timer = setInterval(send, 3900);
  }

  stop() {
    clearInterval(this.timer);
  }
}
