import type { ChatConnector, ChatMessage, Platform, Role } from '../types';
const examples = [
  { text: '¡Qué gusto verles en el directo!', user: 'LunaPixel', platform: 'twitch', language: 'es' },
  { text: 'The stream sounds great tonight.', user: 'PixelHarbor', platform: 'kick', language: 'en' },
  { text: '!discord', user: 'Nightbot', platform: 'twitch', language: 'es' },
  { text: 'Saludos a toda la comunidad.', user: 'NebulaMX', platform: 'tiktok', language: 'es' },
  { text: 'Welcome in, everyone!', user: 'EchoLane', platform: 'twitch', language: 'en' },
] as const;

export type SimulatorMode = 'regular' | 'crowd';
const crowdNames = ['Luna', 'Mar', 'Rio', 'Sol', 'Nova', 'Nube', 'Brisa', 'Eco'];
const crowdSuffixes = ['Pixel', 'Norte', 'Luz', 'Nova', 'Rayo', 'Menta', 'Sky', 'Onda'];
const crowdViewers = crowdSuffixes.flatMap((_, offset) =>
  crowdNames.map((name, index) => name + crowdSuffixes[(index + offset) % crowdSuffixes.length]));
const crowdPlatforms = ['twitch', 'kick', 'tiktok'] as const;
const crowdLines = {
  es: {
    opening: ['¡Hola!', 'Acabo de llegar.', 'Qué gusto verlos.', 'Saludos desde casa.', 'Buenas, chat.', 'Aquí seguimos.', 'Ya llegué al directo.', 'Vine a saludar.'],
    followup: ['Aquí se escucha bien.', 'Me gusta ver los colores.', 'La voz se oye clara.', 'Se ve bien en el móvil.', 'El chat se mueve rápido.', 'Que siga el directo.', 'Ya vi el icono del canal.', 'Hoy hay mucha gente.'],
  },
  en: {
    opening: ['Hi there!', 'Just got here.', 'Good to see you.', 'Hello from home.', 'Hey, chat.', 'Still watching.', 'I made it to the stream.', 'Dropping by to say hi.'],
    followup: ['The sound is clear.', 'I like the colors.', 'The voice comes through.', 'It looks good on mobile.', 'Chat is moving fast.', 'Keep the stream going.', 'I can see the platform icon.', 'Lots of people here today.'],
  },
} as const;

function crowdedChat(index: number) {
  // Four arrivals, then a reply from the first of those viewers.
  const group = Math.floor(index / 5);
  const spot = index % 5;
  const viewer = (group * 4 + (spot === 4 ? 0 : spot)) % crowdViewers.length;
  const language = viewer % 5 === 1 ? 'en' : 'es';
  const { opening, followup } = crowdLines[language];
  const line = (index * 3 + Math.floor(index / opening.length)) % followup.length;
  const text = opening[index % opening.length] + ' ' + followup[line];
  return simulate(text, crowdViewers[viewer], crowdPlatforms[viewer % crowdPlatforms.length], language);
}

export function simulate(text: string, user: string, platform: Platform, language: string, role: Role = 'viewer', priority = false): ChatMessage {
  return {
    id: crypto.randomUUID(), source: 'simulator', text, user: user.trim() || 'Invitado',
    platform, language, roles: [role], channel: 'streamvox-demo', date: Date.now(),
    metadata: { event: priority ? 'highlight' : 'chat' },
  };
}

export class Simulator implements ChatConnector {
  private timer?: ReturnType<typeof setInterval>;
  private index = 0;

  start(onMessage: (message: ChatMessage) => void, mode: SimulatorMode = 'regular') {
    this.stop();
    let crowdIndex = 0;
    const send = () => {
      if (mode === 'crowd') {
        onMessage(crowdedChat(crowdIndex++));
        return;
      }
      const item = examples[this.index++ % examples.length];
      onMessage(simulate(item.text, item.user, item.platform, item.language));
    };
    send();
    this.timer = setInterval(send, mode === 'crowd' ? 360 : 3900);
  }

  stop() {
    clearInterval(this.timer);
  }
}
